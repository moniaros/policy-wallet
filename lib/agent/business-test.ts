import { z } from "zod"
import { day } from "@/lib/review/rules"

/**
 * What an advisor's own business would lose if something it leans on went away.
 *
 * Arithmetic over the premiums the policies state and the commission rates the
 * advisor set. No forecast and no probability: the advisor picks the event and
 * how much of it comes back, and the page shows the sum.
 *
 * Pure. `business-data.ts` reads the policies.
 */

export interface BookLine {
    policyId: string
    clientId: string
    client: string
    insurer: string
    /** Taxonomy branch id. */
    line: string
    premium: number
    /** Commission rate as a fraction, or null when the plan does not include commission figures. */
    rate: number | null
    /** Calendar days to the end of the cover, or null when no end is recorded. */
    daysLeft: number | null
}

const share = z.number().int().min(0).max(100)
export const scenarioSchema = z.discriminatedUnion("type", [
    /** An insurer leaves; `keep` percent of its premiums move to another one. */
    z.object({ type: z.literal("insurer"), insurer: z.string().trim().min(1).max(200), keep: share }),
    /** The clients with the most premium leave. */
    z.object({ type: z.literal("clients"), count: z.number().int().min(1).max(20) }),
    /** Of what expires within `days`, `lost` percent is not renewed. */
    z.object({ type: z.literal("renewals"), days: z.union([z.literal(30), z.literal(60), z.literal(90)]), lost: share }),
    z.object({ type: z.literal("line"), line: z.string().min(1).max(64), keep: share }),
    /** Commission falls by whole points, on one line or on all («»). */
    z.object({ type: z.literal("commission"), line: z.string().max(64), points: z.number().int().min(1).max(30) }),
])
export type Scenario = z.infer<typeof scenarioSchema>
export const SCENARIOS = ["insurer", "clients", "renewals", "line", "commission"] as const
export type ScenarioType = (typeof SCENARIOS)[number]

export const BUSINESS_KIND = "businessPlan"
export const businessPlanSchema = z.object({
    kind: z.literal(BUSINESS_KIND),
    scenario: scenarioSchema,
    note: z.string().trim().min(1).max(1000),
    due: day.optional(),
    done: z.boolean(),
    /** Yearly loss the page showed when the plan was saved, in euros. */
    loss: z.number().int().min(0).max(1_000_000_000),
    /** What that figure was about. */
    of: z.enum(["premium", "commission"]),
})
export type BusinessPlan = z.infer<typeof businessPlanSchema>

/** One plan per event: another insurer is another plan, a changed percentage is not. */
export const scenarioKey = (s: Scenario) =>
    s.type === "insurer" ? `insurer:${s.insurer}` : s.type === "line" ? `line:${s.line}` : s.type === "commission" ? `commission:${s.line}` : s.type

export interface Side { before: number; lost: number }
export interface BusinessResult {
    premium: Side
    /** Null when any commission rate is out of the reader's plan. */
    commission: Side | null
    /** Clients touched, with what each one brings today, largest first. */
    affected: { clientId: string; client: string; policies: number; premium: number }[]
    policies: number
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

export function byKey(book: readonly BookLine[], key: "insurer" | "clientId" | "line") {
    const groups = new Map<string, { id: string; name: string; premium: number; policies: number }>()
    for (const line of book) {
        const group = groups.get(line[key]) ?? { id: line[key], name: key === "clientId" ? line.client : line[key], premium: 0, policies: 0 }
        group.premium += line.premium
        group.policies += 1
        groups.set(line[key], group)
    }
    return [...groups.values()].sort((a, b) => b.premium - a.premium || a.name.localeCompare(b.name, "el"))
}

export function runBusinessTest(book: readonly BookLine[], scenario: Scenario): BusinessResult {
    let hit: readonly BookLine[]
    let part = 1
    if (scenario.type === "insurer") {
        hit = book.filter((l) => l.insurer === scenario.insurer)
        part = 1 - scenario.keep / 100
    } else if (scenario.type === "clients") {
        const largest = new Set(byKey(book, "clientId").slice(0, scenario.count).map((c) => c.id))
        hit = book.filter((l) => largest.has(l.clientId))
    } else if (scenario.type === "renewals") {
        hit = book.filter((l) => l.daysLeft !== null && l.daysLeft >= 0 && l.daysLeft <= scenario.days)
        part = scenario.lost / 100
    } else if (scenario.type === "line") {
        hit = book.filter((l) => l.line === scenario.line)
        part = 1 - scenario.keep / 100
    } else {
        hit = book.filter((l) => !scenario.line || l.line === scenario.line)
    }
    const premiumLost = scenario.type === "commission" ? 0 : sum(hit.map((l) => l.premium)) * part
    const paid = book.every((l) => l.rate !== null)
    const commissionLost = scenario.type === "commission"
        // A rate cannot fall below zero.
        ? sum(hit.map((l) => l.premium * Math.min(scenario.points / 100, l.rate ?? 0)))
        : sum(hit.map((l) => l.premium * (l.rate ?? 0))) * part
    return {
        premium: { before: sum(book.map((l) => l.premium)), lost: premiumLost },
        commission: paid ? { before: sum(book.map((l) => l.premium * (l.rate ?? 0))), lost: commissionLost } : null,
        affected: part > 0 ? byKey(hit, "clientId").map((c) => ({ clientId: c.id, client: c.name, policies: c.policies, premium: c.premium })) : [],
        policies: part > 0 ? hit.length : 0,
    }
}

/** The figure a plan is saved with: commission where it is shown, premium otherwise. */
export function headline(result: BusinessResult): { of: "premium" | "commission"; loss: number } {
    return result.commission ? { of: "commission", loss: Math.round(result.commission.lost) } : { of: "premium", loss: Math.round(result.premium.lost) }
}
