import { randomUUID } from "node:crypto"
import { checkupFlagContradicted } from "@/lib/prevention/checkup-evidence"
import { currentUpload, PREVENTION_POLICY_SELECT } from "@/lib/prevention/service"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import { db } from "@/lib/db"
import { emit } from "@/lib/notifications/dispatch"
import { logger } from "@/lib/logger"
import { NOTIFICATION_EVENTS } from "@/lib/notifications/registry"
import { athensDate } from "@/lib/wellness/nudges"
import { NON_LIVE_POLICY_STATUSES, resolvePolicyLifecycle } from "@/lib/policy-status"

async function checkupAvailable(row: { userId: string; policyKey: string; year: number }, now: Date) {
    if (!row.policyKey) return false
    // A December opt-in may cross New Year, unless the owner has since
    // recorded a newer choice. Apply this before queuing AND on retries.
    if (row.year < Number(athensDate(now).slice(0, 4))) {
        const superseded = await db.healthBenefitUsage.findFirst({
            where: { userId: row.userId, policyKey: row.policyKey, benefit: "annual_checkup", year: { gt: row.year } },
            select: { id: true },
        })
        if (superseded) return false
    }
    const policy = await db.policy.findFirst({
        where: { id: row.policyKey, ownerUserId: row.userId },
        select: PREVENTION_POLICY_SELECT,
    })
    if (!policy || (NON_LIVE_POLICY_STATUSES as readonly string[]).includes(policy.status)) return false
    if (preventionHubEnabled()) {
        const current = await currentUpload(row.userId, policy, now)
        return !!current && !current.historical && !current.upcoming && !current.sourceChanged && current.items.some(item => item.legacyCheckup)
    }
    if (checkupFlagContradicted(policy.acordData)) return false
    const checkup = (policy.acordData as { health?: { annualCheckupIncluded?: boolean } } | null)?.health
    return checkup?.annualCheckupIncluded !== false &&
        !["expired", "upcoming"].includes(resolvePolicyLifecycle(policy, now).status)
}

// Return links and delayed deliveries must resolve the same current occurrence.
export async function currentCheckupPolicy(event: { userId: string; dedupeKey: string | null }, now: Date) {
    const match = /^benefit_reminder:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(event.dedupeKey ?? "")
    if (!match || match[2] > athensDate(now)) return null
    const row = await db.healthBenefitUsage.findFirst({
        where: { id: match[1], userId: event.userId, benefit: "annual_checkup" },
        select: { userId: true, policyKey: true, year: true, status: true, intent: true, remindAt: true, remindedAt: true },
    })
    if (!row?.remindedAt || row.remindAt?.toISOString().slice(0, 10) !== match[2] ||
        row.status === "completed" || row.status === "archived" || row.intent === "not_relevant") return null
    return await checkupAvailable(row, now) ? row.policyKey : null
}

export async function mayDeliverCheckup(event: Parameters<typeof currentCheckupPolicy>[0], now: Date) {
    return (await currentCheckupPolicy(event, now)) !== null
}

/**
 * Prevention brief P1 — the follow-up the PERSON chose. Daily: every
 * check-up row whose `remindAt` has arrived, not yet reminded, not done and
 * not marked «not relevant», gets one `benefit_reminder` and is stamped.
 *
 * It reads live state, so a changed date or a «done» cancels by
 * construction. A policy that has since been deleted, cancelled or has
 * expired cancels the reminder instead of sending it: the benefit it names
 * no longer applies. The 15 January send to everyone was retired 2026-09-24: a
 * reminder nobody asked for is not the person's choice.
 */
export async function runCheckupReminderScan(now: Date = new Date()): Promise<{ due: number; reminded: number; cancelled: number; errors: string[] }> {
    const summary = { due: 0, reminded: 0, cancelled: 0, errors: [] as string[] }
    const today = new Date(`${athensDate(now)}T00:00:00Z`)
    try {
        const due = await db.healthBenefitUsage.findMany({
            where: {
                benefit: "annual_checkup",
                remindAt: { lte: today },
                remindedAt: null,
                status: { notIn: ["completed", "archived"] },
                OR: [{ intent: null }, { intent: { not: "not_relevant" } }],
            },
            select: { id: true, userId: true, policyKey: true, year: true, remindAt: true, updatedAt: true },
        })
        summary.due = due.length
        for (const row of due) {
            try {
                if (!await checkupAvailable(row, now)) {
                    const cleared = await db.healthBenefitUsage.updateMany({ where: { id: row.id, updatedAt: row.updatedAt, remindAt: row.remindAt, remindedAt: null }, data: { remindAt: null } })
                    summary.cancelled += cleared.count
                    continue
                }
                // Lock screens and email previews should never expose policy or health details.
                const copy = NOTIFICATION_EVENTS.benefit_reminder.copy!
                await db.$transaction(async tx => {
                    // Competes on the same row as the explicit migration to a personal plan.
                    // A scan that read the old schedule before cancellation cannot send afterwards.
                    const claimed = await tx.healthBenefitUsage.updateMany({ where: { id: row.id, remindAt: row.remindAt, updatedAt: row.updatedAt, remindedAt: null }, data: { remindedAt: now } })
                    if (!claimed.count) return
                    const delivery = await emit({
                        event: "benefit_reminder",
                        userId: row.userId,
                        title: copy.title,
                        message: copy.message,
                        relatedObjectType: "prevention",
                        relatedObjectId: "return:" + randomUUID(),
                        dedupeKey: `benefit_reminder:${row.id}:${row.remindAt!.toISOString().slice(0, 10)}`,
                    })
                    if (!delivery.written && !delivery.deduped) throw new Error('delivery_not_recorded')
                    summary.reminded++
                }, { timeout: 30000 })
            } catch (err) {
                summary.errors.push(`row ${row.id}: ${err}`)
            }
        }
    } catch (err) {
        const msg = `Check-up reminder scan failed: ${err}`
        summary.errors.push(msg)
        logger("error", msg)
    }
    return summary
}
