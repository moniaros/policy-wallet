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
 * it, so the number the person sees is the number the gate applies.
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
export async function unacceptedAdvisorIds(ownerUserId: string, client: Pick<Prisma.TransactionClient, "customerRelationship"> | Pick<typeof db, "customerRelationship"> = db): Promise<string[]> {
    const relationships = await client.customerRelationship.findMany({
        where: { policyholderUserId: ownerUserId },
        select: { agentUserId: true, status: true, activationStatus: true },
    })
    return relationships.filter((rel) => !advisorWasAccepted(rel)).map((rel) => rel.agentUserId)
}

/** Spread into a Policy where clause: leave out rows these users created. */
export function notWrittenBy(creatorIds: readonly string[]): Prisma.PolicyWhereInput {
    return creatorIds.length > 0 ? { createdByUserId: { notIn: [...creatorIds] } } : {}
}

/** Pending uploads reserve a place. Soft deletion releases it just like
 * a storage-backed deletion. Retained contracts still occupy storage. */
export async function storedPolicyCount(ownerUserId: string, client: Pick<Prisma.TransactionClient, "policy" | "customerRelationship"> | Pick<typeof db, "policy" | "customerRelationship"> = db) {
    return client.policy.count({
        where: { ownerUserId, status: { not: "deleted" }, ...notWrittenBy(await unacceptedAdvisorIds(ownerUserId, client)) },
    })
}

/** Serialize the final capacity check with creation. Two tabs may both pass
 * the early read before document validation, but cannot take the same place. */
export async function policyPlaceAvailable(tx: Prisma.TransactionClient, owner: string, limit?: number) {
    if (limit === undefined) return true
    await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${owner} FOR UPDATE`
    const count = await storedPolicyCount(owner, tx)
    return count < limit
}

export class PolicyCapacityError extends Error {
    constructor() { super("POLICY_LIMIT_REACHED") }
}

/** Used before showing add actions on pages that already read every owned,
 * non-deleted policy. Only re-count when an advisor can affect the result. */
export async function fullWalletCapacity(owner: string, limit: number | null, owned: readonly { createdByUserId: string }[]) {
    if (limit == null || owned.length < limit) return null
    const used = owned.some(p => p.createdByUserId !== owner) ? await storedPolicyCount(owner) : owned.length
    return used >= limit ? { used, limit } : null
}
