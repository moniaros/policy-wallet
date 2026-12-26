import { db } from "@/lib/db"
import { RENEWAL_DECISION, renewalDecisionSchema, type RenewalChoice, type RenewalDecision } from "./records"

/** The person's renewal decisions, by policy and term. */
export async function renewalDecisions(userId: string): Promise<Map<string, RenewalDecision>> {
    const rows = await db.reviewEntry.findMany({ where: { userId, kind: RENEWAL_DECISION }, select: { key: true, details: true } })
    return new Map(rows.flatMap(({ key, details }) => {
        const parsed = renewalDecisionSchema.safeParse(details)
        return parsed.success ? [[key, parsed.data] as const] : []
    }))
}

/** Only what was chosen, for the lists that stop asking once a renewal is settled. */
export async function renewalChoices(userId: string): Promise<Map<string, RenewalChoice | null>> {
    return new Map([...(await renewalDecisions(userId))].map(([key, decision]) => [key, decision.choice]))
}
