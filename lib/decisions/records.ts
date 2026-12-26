import { z } from "zod"
import { day } from "@/lib/review/rules"

/**
 * What a policyholder decided about a renewal, or about a damage. Rows of
 * `review_entries` that belong to the person who wrote them, so the data export
 * and the erasure already carry them and no table is needed.
 *
 * They are not the paid planner's `renewal` and `claim` records: those keep price
 * history and case files, these keep one decision and the day it comes back.
 */
export const RENEWAL_DECISION = "renewalDecision"
export const CLAIM_DECISION = "claimDecision"

const euros = z.number().min(0).max(10_000_000).nullable()
const text = (max: number) => z.string().trim().max(max)

export const RENEWAL_CHOICES = ["keep", "negotiate", "switch", "stop"] as const
export type RenewalChoice = (typeof RENEWAL_CHOICES)[number]
/** How the cover of an offer compares, in the person's own reading of it. */
export const COVER_READINGS = ["unknown", "same", "less", "more"] as const
export type CoverReading = (typeof COVER_READINGS)[number]

export const offerSchema = z.object({
    name: text(80),
    premium: euros,
    excess: euros,
    limit: euros,
    cover: z.enum(COVER_READINGS),
})
export type Offer = z.infer<typeof offerSchema>
export const MAX_OFFERS = 3

export const renewalDecisionSchema = z.object({
    kind: z.literal(RENEWAL_DECISION),
    /** The end of the term it is about. The next term starts undecided. */
    end: day,
    /** Null: offers are saved, nothing is decided yet. */
    choice: z.enum(RENEWAL_CHOICES).nullable(),
    offers: z.array(offerSchema).max(MAX_OFFERS),
    /** Corrections to what the policy states today; null leaves the policy's own figure. */
    current: z.object({ premium: euros, excess: euros, limit: euros }),
    due: day.nullable(),
    note: text(500),
})
export type RenewalDecision = z.infer<typeof renewalDecisionSchema>

export const CLAIM_CHOICES = ["claim", "self", "ask"] as const
export type ClaimChoice = (typeof CLAIM_CHOICES)[number]
export const CLAIM_EVENTS = ["car", "fire", "flood", "earthquake", "hospital", "liability", "cyber", "other"] as const
export type ClaimEvent = (typeof CLAIM_EVENTS)[number]

export const claimDecisionSchema = z.object({
    kind: z.literal(CLAIM_DECISION),
    event: z.enum(CLAIM_EVENTS),
    /** The day of the damage. */
    date: day,
    damage: z.number().positive().max(10_000_000),
    excess: euros,
    /** Extra premium per year the insurer said a claim would bring, and for how long. */
    rise: euros,
    years: z.number().int().min(1).max(10),
    choice: z.enum(CLAIM_CHOICES),
    due: day.nullable(),
    note: text(500),
    done: z.boolean(),
})
export type ClaimDecision = z.infer<typeof claimDecisionSchema>

export const renewalKey = (policyId: string, end: string) => `${policyId}:${end}`

/** Is this term settled? Saved offers without a choice, and «I am asking for a better price», are not. */
export const isSettled = (choice: RenewalChoice | null | undefined) => !!choice && choice !== "negotiate"
