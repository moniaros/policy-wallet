import { relationshipEnded } from "@/lib/agent-visibility"

/** What `senderStillAdvises` needs from a questionnaire instance. */
export const LIVE_SENDER_SELECT = {
    sentByUserId: true,
    relationship: { select: { agentUserId: true, status: true } },
} as const

/**
 * Is the advisor who sent this questionnaire still the customer's advisor?
 * Answers can be health answers, and an advisor's access ends with the
 * relationship — by dismissal or by transfer to a colleague — so one that no
 * longer is receives none, and reads none.
 */
export function senderStillAdvises(instance: { sentByUserId: string; relationship: { agentUserId: string; status: string } }): boolean {
    return instance.relationship.agentUserId === instance.sentByUserId && !relationshipEnded(instance.relationship.status)
}
