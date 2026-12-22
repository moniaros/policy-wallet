"use server"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/rate-limit"
import { additionalVisit, receiptKey, sameVisit } from "@/lib/review/receipts"
import { checkReview } from "@/lib/review/monitor"
import { revalidatePath } from "next/cache"
import { currentUse, overview, rights, selectEntry } from "@/lib/review/service"
import { allows, money, recordSchema, confirmed } from "@/lib/review/rules"
import { received, targets } from "@/lib/review/permissions"
import { validateUploadFile } from "@/lib/security/file-upload"

import { endCalendar, requestCalendar, respondCalendar } from "@/lib/invites/family-invites"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { z } from "zod"
import { athensDate } from "@/lib/wellness/nudges"

export type Result =
    | Awaited<ReturnType<typeof checkReview>>["status"]
    | "duplicateVisit"
    | "checkLimited"
    | "saved"
    | "invalid"
    | "denied"
    | "failed"
    | "removed"
    | "stale"
    | "file"
    | ""
export async function saveReview(_: Result, form: FormData): Promise<Result> {
    const { dbUser } = await getAuthenticatedUser()
    try {
        if (form.get("action") === "checkNow") {
            try {
                const limit = await rateLimit("review-check:" + dbUser.id, 6, 60000)
                if (!limit.success) return "checkLimited"
                const schedule = await db.jobSchedule.findUnique({
                    where: { name: "checkup-reminder" },
                    select: { enabled: true },
                })
                if (schedule?.enabled === false) return "checkFailed"
                const check = await checkReview(dbUser.id)
                revalidatePath("/review")
                return check.status
            } catch {
                return "checkFailed"
            }
        }
        const status = await write(dbUser.id, form)
        if (status === "saved" || status === "removed") {
            revalidatePath("/review")
            revalidatePath("/dashboard")
            revalidatePath("/dashboard/agent")
            revalidatePath("/wellness")
        }
        return status
    } catch {
        return "failed"
    }
}
/** The stored attachment marker — not part of `recordSchema`, so every rewrite of `details` must carry it over. */
function fileMarker(details: unknown): { file?: string } {
    return details && typeof details === "object" && "file" in details && typeof details.file === "string"
        ? { file: details.file }
        : {}
}
async function write(userId: string, f: FormData): Promise<Result> {
    const read = (k: string) => String(f.get(k) ?? "").trim()
    const id = read("id"),
        policyId = read("policyId") || null
    const action = read("action")
    const audit = (event: string, key: string) =>
        db.activityLog.create({
            data: {
                adminUserId: userId,
                adminEmail: "",
                actionType: "REVIEW_" + event,
                description: "Insurance review",
                metadata: { key },
            },
        })
    if (action === "requestCalendar") {
        if (!(await rights(userId)).family || !f.has("consent")) return "denied"
        const email = normalizeEmail(read("email"))
        if (!z.string().max(254).email().safeParse(email).success) return "invalid"
        if (!(await rateLimit("calendar-invite:" + userId, 10, 3600000)).success) return "checkLimited"
        if (!(await requestCalendar(userId, email))) return "denied"
        await metric(userId, "invite").catch(() => {})
        return "saved"
    }
    if (action === "acceptCalendar" || action === "cancelCalendar" || action === "leaveCalendar") {
        if (!id || !f.has("consent")) return "invalid"
        if (action === "acceptCalendar") {
            const invite = await db.invite.findFirst({
                where: { id, inviteType: "calendar", consumedAt: null, expiresAt: { gt: new Date() } },
                select: { inviterUserId: true },
            })
            if (!invite || !(await rights(invite.inviterUserId)).family) return "denied"
        }
        const ok =
            action === "leaveCalendar"
                ? await endCalendar(id, userId)
                : await respondCalendar(id, userId, action === "acceptCalendar")
        if (!ok) return "stale"
        await audit(action.toUpperCase(), id)
        return "saved"
    }
    if (action === "revoke") {
        const row = await db.reviewEntry.findFirst({
            where: { id, userId, kind: { in: ["calendar", "packet"] }, recipientId: { not: null } },
            select: { id: true },
        })
        if (!row) return "denied"
        await db.$transaction([
            db.reviewEntry.update({ where: { id, userId }, data: { recipientId: null } }),
            audit("REVOKE", id),
        ])
        return "saved"
    }
    if (action === "complete") {
        const row = await db.reviewEntry.findFirst({ where: { userId, id, kind: "calendar" }, select: selectEntry })
        const result = recordSchema.safeParse(row?.details)
        if (!row || !result.success || result.data.kind !== "calendar" || !(await rights(userId)).family)
            return "denied"
        if (row.updatedAt.toISOString() !== read("version")) return "stale"
        const changed = await db.reviewEntry.updateMany({
            where: { userId, id, updatedAt: row.updatedAt },
            data: { details: { ...result.data, done: read("done") === "yes" } },
        })
        return changed.count ? "saved" : "stale"
    }
    if (action === "remove") {
        const row = await db.reviewEntry.findFirst({ where: { userId, id }, select: { id: true, kind: true } })
        if (!row || row.kind === "calendarAccess") return "denied"
        await db.$transaction([
            db.reviewEntry.deleteMany({
                where: {
                    userId,
                    OR: [
                        { id },
                        ...(row.kind === "claim"
                            ? [{ kind: "claimFile", details: { path: ["caseId"], equals: id } }]
                            : []),
                    ],
                },
            }),
            audit("REMOVE_" + row.kind.toUpperCase(), id),
        ])
        return "removed"
    }
    if (action === "reply") {
        const [packet] = await received(userId, "packet", id)
        const reply = read("reply")
        if (packet?.details.kind !== "packet" || !reply || reply.length > 800) return "denied"
        if (packet.updatedAt.toISOString() !== read("version")) return "stale"
        const progress = read("progress")
        if (progress !== "discuss" && progress !== "finished") return "invalid"
        // `packet.details` has been through the schema, which does not know the
        // attachment marker. Writing it back without the marker hid the owner's
        // file from both sides, so it is carried over from the stored row.
        const stored = await db.reviewEntry.findFirst({
            where: { id, recipientId: userId },
            select: { details: true },
        })
        const result = await db.reviewEntry.updateMany({
            where: { id, recipientId: userId, updatedAt: packet.updatedAt },
            data: { details: { ...packet.details, ...fileMarker(stored?.details), reply, progress } },
        })
        if (!result.count) return "stale"
        await audit("REPLY", id)
        return "saved"
    }
    const today = athensDate(new Date())
    const r = await rights(userId)
    if (!r.paid) return "denied"
    const financial = ["cents", "offer", "accepted"]
    if (financial.some((k) => read(k) && money(read(k)) === undefined)) return "invalid"
    const parsed = recordSchema.safeParse({
        ...Object.fromEntries(f),
        contacts: undefined,
        memberId: read("memberId") || undefined,
        due: read("due") || undefined,
        lead: Number(read("lead")),
        units: Number(read("units")),
        checklist: f.getAll("checklist"),
        prepared: f.getAll("prepared"),
        email: f.has("email"),
        done: f.has("done"),
        dependant: f.has("dependant"),
        ...Object.fromEntries(financial.map((k) => [k, money(read(k))])),
    })
    if (!parsed.success) return "invalid"
    const d = parsed.data,
        kind = d.kind
    if (!allows(r, kind)) return "denied"
    if ("date" in d && kind !== "calendar" && d.date > today) return "invalid"
    if ("due" in d && d.due && d.due < today) return "invalid"
    if (kind === "settings" && d.cadence === "off") d.email = false
    const owner = kind === "settings" ? null : await overview(userId, new Date(), false)
    const policy = owner?.active.find((p) => p.id === policyId)
    if (kind !== "settings" && (!policy || !policyId)) return "denied"
    if (kind === "settings" && policyId) return "invalid"
    if (kind !== "settings" && !f.has("consent")) return "invalid"
    const existing = id
        ? await db.reviewEntry.findFirst({ where: { id, userId, policyId, kind }, select: selectEntry })
        : null
    if (id && !existing) return "denied"
    let key = policyId ?? "watch",
        recipientId: string | null = null
    if (d.kind === "receipt") {
        const b = currentUse(owner!, d.item)
        const period = b?.item.period ?? b?.item.logPeriod
        if (
            !b ||
            b.item.policyId !== policyId ||
            b.item.sourceVersion !== d.source ||
            d.period !== (period?.key ?? today.slice(0, 4))
        )
            return "stale"
        const base = receiptKey(d)
        const extra = existing ? additionalVisit(existing, d) : f.has("additionalVisit")
        if (existing && existing.key !== base && !extra) return "stale"
        if (!existing && extra && (read("separate") !== "on" || !z.string().uuid().safeParse(read("token")).success))
            return "invalid"
        if (
            (period && (d.date < period.start || d.date >= period.end)) ||
            (!period && !d.date.startsWith(today.slice(0, 4))) ||
            (!extra && b.usedOn && d.date !== b.usedOn)
        )
            return "invalid"
        if (d.member && !r.family) return "denied"
        if (existing && !r.family) {
            const previous = recordSchema.safeParse(existing.details)
            if (!previous.success || previous.data.kind !== "receipt") return "stale"
            d.member = previous.data.member
        }
        key = existing?.key ?? (extra ? base + "|" + read("token") : base)
    }
    if (d.kind === "paid" || d.kind === "renewal") {
        if (d.end !== policy!.end) return "stale"
        if (d.currency !== policy!.currency) return "invalid"
        if (d.kind === "renewal" && (d.offer != null || d.accepted != null) && !confirmed(d)) return "invalid"
        if (d.kind === "renewal" && confirmed(d) != null && d.cents != null) return "invalid"
        key = JSON.stringify([policyId, d.end])
    }
    if (d.kind === "claim" || d.kind === "calendar" || d.kind === "packet" || d.kind === "member") {
        const token = read("token")
        if (!existing && !/^[a-f0-9-]{36}$/.test(token)) return "invalid"
        key = existing?.key ?? token
        if (d.kind === "packet" || (d.kind === "calendar" && read("grant"))) {
            const recipient = (await targets(userId, policyId!, d.kind)).find((o) => o.grant === read("grant"))
            if (!recipient || existing) return "denied"
            recipientId = recipient.id
            key = recipient.grant + "|" + token
            if (d.kind === "packet") {
                delete d.reply
                delete d.progress
            }
        }
        if (
            d.kind === "calendar" &&
            d.memberId &&
            !owner!.records.some(
                (row) => row.kind === "member" && row.policyId === policyId && row.id === d.memberId,
            )
        )
            return "denied"
        if (d.kind === "calendar" && existing?.recipientId) {
            const previous = recordSchema.safeParse(existing.details)
            if (
                !previous.success ||
                previous.data.kind !== "calendar" ||
                d.title !== previous.data.title ||
                d.memberId !== previous.data.memberId ||
                !f.has("confirmShared")
            )
                return "denied"
        }
        if (d.kind === "claim" && !r.family && d.due) return "denied"
    }
    if (d.kind === "claim") {
        // Only append to the owner's stored version. A raw form cannot replace the log.
        const prior = existing && recordSchema.safeParse(existing.details)
        if (prior && (!prior.success || prior.data.kind !== "claim")) return "stale"
        const contacts = prior?.success && prior.data.kind === "claim" ? [...(prior.data.contacts ?? [])] : []
        const summary = read("contactSummary").trim()
        if (summary) {
            const updated = recordSchema.safeParse({
                ...d,
                contacts: [
                    ...contacts,
                    {
                        date: read("contactDate"),
                        channel: read("channel"),
                        summary,
                    },
                ],
            })
            if (!updated.success || updated.data.kind !== "claim") return "invalid"
            d.contacts = updated.data.contacts
        } else d.contacts = contacts
        if (d.contacts?.some((c) => c.date < d.date || c.date > today)) return "invalid"
        if (d.stage === "closed") delete d.due
    }
    if (d.kind === "claimFile") {
        const token = read("token")
        if (
            id ||
            !/^[a-f0-9-]{36}$/.test(token) ||
            !owner!.records.some((row) => row.kind === "claim" && row.policyId === policyId && row.id === d.caseId)
        )
            return "denied"
        key = d.caseId + "|" + token
    }
    const file = f.get("attachment")
    let attachment: Buffer | undefined
    if (file instanceof File && file.size) {
        if (!["claim", "claimFile", "receipt", "packet"].includes(kind) || (!r.family && kind !== "receipt"))
            return "denied"
        const check = await validateUploadFile(file, { category: "review", maxBytes: 2000000 })
        if (!check.ok || !["image/png", "image/jpeg", "application/pdf"].includes(check.value.canonicalMime))
            return "file"
        attachment = Buffer.from(await file.arrayBuffer())
    }
    if (kind === "claimFile" && !attachment) return "file"
    const details = JSON.parse(JSON.stringify(d))
    if (attachment) details.file = attachment[0] === 37 ? "pdf" : attachment[0] === 137 ? "png" : "jpg"
    else Object.assign(details, fileMarker(existing?.details))
    const result = await db.$transaction(
        async (tx) => {
            const where = { userId_kind_key: { userId, kind, key } }
            const old = await tx.reviewEntry.findUnique({ where, select: { id: true, updatedAt: true } })
            if (old && (!existing || old.id !== id || old.updatedAt.toISOString() !== read("version"))) return false
            if (!old && existing) return false
            if (!old && (await tx.reviewEntry.count({ where: { userId, kind } })) >= 150) return false
            if (d.kind === "receipt") {
                const base = receiptKey(d)
                const others = await tx.reviewEntry.findMany({
                    where: { userId, kind, policyId, key: { startsWith: base }, ...(id ? { id: { not: id } } : {}) },
                    select: { details: true },
                })
                if (!old && key !== base && !others.length) return false
                for (const other of others) {
                    const prior = recordSchema.safeParse(other.details)
                    if (prior.success && prior.data.kind === "receipt" && sameVisit(prior.data, d))
                        return "duplicateVisit" as const
                }
            }
            if (d.kind === "claimFile") {
                const parent = await tx.reviewEntry.findFirst({
                    where: { userId, id: d.caseId, kind: "claim", policyId },
                    select: { id: true },
                })
                if (
                    !parent ||
                    (await tx.reviewEntry.count({
                        where: { userId, kind, policyId, key: { startsWith: d.caseId + "|" } },
                    })) >= 9
                )
                    return false
            }
            const entry = old
                ? await tx.reviewEntry.update({
                      where: { id: old.id, userId, updatedAt: old.updatedAt },
                      data: { details, attachment },
                  })
                : await tx.reviewEntry.create({
                      data: { userId, kind, key, policyId, recipientId, details, attachment },
                  })
            await tx.activityLog.create({
                data: {
                    adminUserId: userId,
                    adminEmail: "",
                    actionType: "REVIEW_" + kind.toUpperCase(),
                    description: "Insurance review",
                    metadata: { key: entry.id },
                },
            })
            return true
        },
        { isolationLevel: "Serializable" },
    )
    if (result === "duplicateVisit") return result
    if (result) {
        if (d.kind === "claim" && !existing) await metric(userId, "claim")
        if (d.kind === "renewal" && confirmed(d) != null) await metric(userId, "saving")
        if (
            d.kind === "settings" &&
            d.cadence !== "off" &&
            (!existing || (existing.details as { cadence?: string })?.cadence === "off")
        )
            await metric(userId, "reminder_on")
    }
    return result ? "saved" : "stale"
}

export async function downloadRecord(id: string) {
    const { dbUser } = await getAuthenticatedUser()
    if (typeof id !== "string" || !id || id.length > 100) return null
    const owner = await db.reviewEntry.findFirst({ where: { userId: dbUser.id, id }, select: { id: true } })
    if (!owner && !(await received(dbUser.id, "packet", id)).length) return null
    const row = await db.reviewEntry.findFirst({
        where: {
            id,
            // The owner's own record outlives its policy (a managing agent may
            // have deleted it); a recipient only ever reads a live policy's.
            ...(owner
                ? { userId: dbUser.id, OR: [{ policyId: null }, { policy: { status: { not: "deleted" } } }] }
                : { recipientId: dbUser.id, kind: "packet", policy: { status: { not: "deleted" } } }),
        },
        select: { attachment: true },
    })
    if (!row?.attachment) return null
    await db.activityLog.create({
        data: {
            adminUserId: dbUser.id,
            adminEmail: "",
            actionType: "REVIEW_FILE_OPEN",
            description: "Private record",
            metadata: { key: id },
        },
    })
    return {
        base64: row.attachment.toString("base64"),
        ext: row.attachment[0] === 37 ? "pdf" : row.attachment[0] === 137 ? "png" : "jpg",
    }
}

import { metric } from "@/lib/review/metrics"
export async function interaction(
    kind: "report" | "preview" | "upgrade" | "overlap" | "digest" | "comparison" | "benefit_discovered",
) {
    if (!["report", "preview", "upgrade", "overlap", "digest", "comparison", "benefit_discovered"].includes(kind))
        return
    const { dbUser } = await getAuthenticatedUser()
    await metric(dbUser.id, kind)
}
