import { z } from "zod"
import { day } from "@/lib/review/rules"

/**
 * What someone decided to do about a risk: the treatment step of a risk register
 * (ISO 31000 names the same four). Kept in `review_entries`, one row per writer
 * and risk, so it needs no table of its own.
 *
 * An advisor's decision about a client is the ADVISOR's row (`userId`), and the
 * client is its subject (`recipientId`). The client's export and erasure find it
 * there; see `SUBJECT_KINDS`.
 */
export const DECISION_KIND = "riskDecision"
export const FIGURES_KIND = "riskFigures"
/** An advisor's own record of a talk with a client. */
export const MEETING_KIND = "clientMeeting"
/** Kinds whose recipient is the person the record is ABOUT, not someone it was shared with. */
export const SUBJECT_KINDS: readonly string[] = [DECISION_KIND, FIGURES_KIND, MEETING_KIND]

export const TREATMENTS = ["reduce", "transfer", "retain", "avoid"] as const
export type Treatment = (typeof TREATMENTS)[number]
export const RESPONSIBLE = ["client", "advisor", "both"] as const
export type Responsible = (typeof RESPONSIBLE)[number]

export const decisionSchema = z.object({
    kind: z.literal(DECISION_KIND),
    /** Which risk, spelled out for the person's data export; the row's key carries it too. */
    risk: z.string().max(64).optional(),
    choice: z.enum(TREATMENTS),
    who: z.enum(RESPONSIBLE),
    due: day.optional(),
    note: z.string().trim().max(500),
    done: z.boolean(),
    /** The engine's status when this was decided, so a later change can be pointed out. */
    seen: z.string().max(40),
})
export type RiskDecision = z.infer<typeof decisionSchema>

const euros = z.number().int().min(0).max(100_000_000).nullable()
export const figuresSchema = z.object({
    kind: z.literal(FIGURES_KIND),
    income: euros,
    savings: euros,
    mortgage: euros,
    loans: euros,
    /** Keyed by event, or by event and policy for a building or a car. */
    inputs: z.record(z.string().max(200), z.object({
        amount: euros.optional(),
        share: z.number().int().min(1).max(100).optional(),
        years: z.number().int().min(1).max(30).optional(),
        months: z.number().int().min(1).max(60).optional(),
    })).refine((r) => Object.keys(r).length <= 60),
})
export type RiskFigures = z.infer<typeof figuresSchema>

export const meetingSchema = z.object({
    kind: z.literal(MEETING_KIND),
    date: day,
    /** What was discussed, in the words of the agenda on that day. */
    topics: z.array(z.string().trim().min(1).max(300)).max(60),
    note: z.string().trim().max(4000),
    next: day.optional(),
})
export type ClientMeeting = z.infer<typeof meetingSchema>

export const entryKey = (part: string, subjectId: string, writerId: string) => (writerId === subjectId ? part : `${subjectId}:${part}`)

/** Does the risk look different from when the decision was made? */
export const changedSince = (decision: Pick<RiskDecision, "seen">, status: string) => decision.seen !== status
