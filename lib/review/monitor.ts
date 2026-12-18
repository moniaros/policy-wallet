import { createHash } from "node:crypto"
import { db } from "@/lib/db"
import { emit } from "@/lib/notifications/dispatch"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import { overview, rights } from "./service"
import { scheduleBucket, recordSchema } from "./rules"
import { signals, preference } from "./signals"

export async function mayRetryReview(userId: string, channel: string, now: Date) {
    if (!preventionHubEnabled()) return false
    const v = await overview(userId, now)
    const s = preference(v)
    return (
        v.permission.monitor &&
        !!s &&
        s.cadence !== "off" &&
        (channel === "in_app" || (channel === "email" && s.email)) &&
        signals(v, s.lead).some((a) => a.urgent || s.cadence === "monthly")
    )
}

// Every account is reconsidered on the daily job. Cadence limits delivery, never the scan.
// Store a one-way fingerprint of the reasons, never a policy identifier in notification previews.
export async function scanReviews(now = new Date()) {
    const results = { checked: 0, written: 0, failed: 0 }
    if (!preventionHubEnabled()) return results
    let cursor = ""
    for (;;) {
        const batch = await db.reviewEntry.findMany({
            where: { kind: "settings", id: { gt: cursor } },
            select: { id: true, userId: true, details: true },
            orderBy: { id: "asc" },
            take: 40,
        })
        if (!batch.length) break
        for (const row of batch) {
            cursor = row.id
            try {
                const parsed = recordSchema.safeParse(row.details)
                if (
                    !parsed.success ||
                    parsed.data.kind !== "settings" ||
                    parsed.data.cadence === "off" ||
                    !(await rights(row.userId)).monitor
                )
                    continue
                const v = await overview(row.userId, now)
                results.checked++
                const s = preference(v)
                if (!v.permission.monitor || !s || s.cadence === "off") continue
                const monthly = s.cadence === "monthly"
                const items = signals(v, s.lead).filter((a) => monthly || a.urgent)
                if (!items.length) continue
                const fingerprint = createHash("sha256")
                    .update(JSON.stringify(items.map((a) => a.id).sort()))
                    .digest("hex")
                const period = scheduleBucket(s.cadence, v.today)
                const last = await db.notificationEvent.findFirst({
                    where: { userId: row.userId, eventType: "review_ready", channel: "in_app" },
                    orderBy: { createdAt: "desc" },
                    select: { relatedObjectId: true, createdAt: true },
                })
                if (!monthly && last?.relatedObjectId === fingerprint) continue
                if (last && now.getTime() - last.createdAt.getTime() < 20 * 3600000) continue
                const event = await emit({
                    event: "review_ready",
                    userId: row.userId,
                    title: { en: "Your review is ready", el: "Η ανασκόπησή σας είναι έτοιμη" },
                    message: {
                        en: "Sign in to see what needs your attention.",
                        el: "Συνδεθείτε για να δείτε τι χρειάζεται την προσοχή σας.",
                    },
                    relatedObjectType: "insurance_review",
                    relatedObjectId: fingerprint,
                    dedupeKey: "review:" + s.cadence + ":" + period,
                    only: s.email ? ["in_app", "email"] : ["in_app"],
                })
                results.written += event.written
                if (event.failed.length) results.failed++
            } catch {
                results.failed++
            }
        }
        if (batch.length < 40) break
    }
    return results
}
