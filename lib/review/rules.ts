import { z } from "zod"
import type { UserEntitlements } from "@/types/subscription-entitlements"

export const kinds = [
    "settings",
    "receipt",
    "paid",
    "renewal",
    "claim",
    "claimFile",
    "member",
    "calendar",
    "packet",
] as const
export type Kind = (typeof kinds)[number]
export const outcomes = [
    "considering",
    "renewed",
    "changedInsurer",
    "changedCover",
    "negotiated",
    "cancelled",
] as const
export const periods = ["off", "monthly", "weekly", "daily"] as const
export const stages = ["draft", "contacted", "waiting", "closed"] as const
export const channels = ["phoneCall", "mailContact", "meeting", "other"] as const
export const incidents = ["motor", "property", "health", "travel", "other"] as const
export const topics = ["renewal", "report", "question", "prevention", "gap", "claim"] as const
export function access(e: Pick<UserEntitlements, "isPaid" | "tier" | "limits">) {
    const paid = e.isPaid && (e.tier === "plus" || e.tier === "pro")
    return {
        paid,
        family: paid && e.tier === "pro",
        monitor: paid && e.limits.notifications,
        advice: paid && e.limits.agentCollaboration,
    }
}
export type Rights = ReturnType<typeof access>
export function allows(r: Rights, kind: Kind) {
    if (!r.paid) return false
    if (kind === "member" || kind === "calendar" || kind === "claimFile") return r.family
    if (kind === "settings") return r.monitor
    if (kind === "packet") return r.advice
    return true
}

export const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v)
const key = z.string().min(1).max(280)
const note = z.string().trim().max(800)
const label = z.string().trim().min(1).max(90)
const cents = z.number().safe().int().min(0).max(1000000000)
const currency = z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => Intl.supportedValuesOf("currency").includes(c))
const follow = { due: day.optional() }
export const recordSchema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("settings"),
        cadence: z.enum(periods),
        email: z.boolean(),
        lead: z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90)]),
    }),
    z.object({
        kind: z.literal("receipt"),
        date: day,
        item: key,
        source: key,
        period: key,
        units: z.number().int().min(1).max(999),
        cents: cents.optional(),
        currency,
        member: note,
        provider: note,
        note,
    }),
    z.object({ kind: z.literal("paid"), date: day, cents: cents.positive(), currency, end: day }),
    z.object({
        kind: z.literal("renewal"),
        date: day,
        end: day,
        outcome: z.enum(outcomes),
        prepared: z
            .array(z.enum(["price", "terms", "extras"]))
            .max(3)
            .optional(),
        reading: z.string().max(512).optional(),
        currency,
        cents: cents.optional(),
        offer: cents.optional(),
        accepted: cents.optional(),
        note,
        ...follow,
    }),
    z.object({
        kind: z.literal("claim"),
        date: day,
        incident: z.enum(incidents),
        contacts: z
            .array(z.object({ date: day, channel: z.enum(channels), summary: note.min(1) }))
            .max(100)
            .optional(),
        location: label,
        stage: z.enum(stages),
        note,
        checklist: z.array(z.enum(["photos", "receipt", "contact", "terms"])).max(4),
        ...follow,
    }),
    z.object({ kind: z.literal("claimFile"), caseId: key, title: label }),
    z.object({ kind: z.literal("member"), name: label, dependant: z.boolean(), note }),
    z.object({ kind: z.literal("calendar"), date: day, title: label, done: z.boolean(), memberId: key.optional() }),
    z.object({
        kind: z.literal("packet"),
        topic: z.enum(topics),
        note: note.min(1),
        reply: note.optional(),
        progress: z.enum(["discuss", "finished"]).optional(),
        ...follow,
    }),
])
export type Details = z.infer<typeof recordSchema>
export function money(value: string) {
    if (!/^\d{1,8}([.,]\d{1,2})?$/.test(value.trim())) return undefined
    return Math.round(Number(value.trim().replace(",", ".")) * 100)
}
export function confirmed(d: Extract<Details, { kind: "renewal" }>) {
    return d.outcome === "negotiated" &&
        d.offer != null &&
        d.accepted != null &&
        d.accepted > 0 &&
        d.offer > d.accepted
        ? d.offer - d.accepted
        : null
}
export function totals(rows: { currency: string; cents: number }[]) {
    const sums = new Map<string, number>()
    for (const row of rows) sums.set(row.currency, (sums.get(row.currency) ?? 0) + row.cents)
    return Array.from(sums, ([currency, cents]) => ({ currency, cents }))
}
export function inDays(date: string, today: string) {
    return (Date.parse(date) - Date.parse(today)) / 86400000
}
export function scheduleBucket(cadence: (typeof periods)[number], date: string) {
    if (cadence === "off") return null
    if (cadence === "monthly") return date.slice(0, 7)
    if (cadence === "daily") return date
    const d = new Date(date)
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
    return d.toISOString().slice(0, 10)
}
