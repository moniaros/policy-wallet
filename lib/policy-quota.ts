/**
 * Which of an owner's policies count against THEIR plan's policy limit
 * (journeys audit 2026-11-25, A12).
 *
 * Every owned row used to count, so an advisor the person never accepted could
 * fill a free account's slots from the agent side — `addCustomer` creates a
 * `pending_activation` relationship to any account by email — and the person's
 * own upload then hit «POLICY_LIMIT_REACHED». Policies written by an advisor
 * whose relationship the owner has not accepted are not the owner's choice and
 * do not consume the owner's quota.
 *
 * Kept tiny and dependency-light on purpose: the quota gates (subscription-
 * limits, the batch-create route) and the account page's usage meter all read
 * it, so the number the person sees is the number the gate applies. Callers
 * keep their `{ ownerUserId, … }` where clause inline and spread
 * `notWrittenBy(...)` into it, so the live-policy-status guard still sees each
 * ownership query.
 */

import type { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { isConsentedRelationship } from "@/lib/agent-consent"

/**
 * The relationship that let an advisor write into this account is one its
 * person ACCEPTED: they redeemed the invite, typed the code or pressed
 * «Αποδοχή» (status active / activationStatus "activated"), or initiated it by
 * sharing a policy (activationStatus "active"). Termination after acceptance
 * keeps it accepted — what was written then was written with consent.
 */
export function advisorWasAccepted(rel: { status: string; activationStatus: string | null }): boolean {
    return rel.status === "active" || isConsentedRelationship(rel)
}

/** Advisors with a relationship to `ownerUserId` that the owner never accepted. */
export async function unacceptedAdvisorIds(ownerUserId: string): Promise<string[]> {
    const relationships = await db.customerRelationship.findMany({
        where: { policyholderUserId: ownerUserId },
        select: { agentUserId: true, status: true, activationStatus: true },
    })
    return relationships.filter((rel) => !advisorWasAccepted(rel)).map((rel) => rel.agentUserId)
}

/** Spread into a Policy where clause: leave out rows these users created. */
export function notWrittenBy(creatorIds: readonly string[]): Prisma.PolicyWhereInput {
    return creatorIds.length > 0 ? { createdByUserId: { notIn: [...creatorIds] } } : {}
}
