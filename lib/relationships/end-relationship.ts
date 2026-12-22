/**
 * Everything that ends WITH an advisor–customer relationship, as one list of
 * writes for the caller's transaction. Two things end one by status: either
 * side disconnecting (relationship-actions.ts terminateRelationship) and a
 * sign-in address that changes before it was ever proven, which voids the
 * requests advisors sent to it (lib/auth/email-change.ts). A transfer moves the
 * relationship instead (lib/services/team.service.ts).
 *
 * Termination is a status flip plus revocation, never data deletion.
 *
 * Not a "use server" module: nothing here is an endpoint, and the caller has
 * already decided who may end what.
 */

import { Prisma } from "@prisma/client"
import type { DbClient } from "@/lib/db"

export type EndingRelationship = {
    id: string
    agentUserId: string
    policyholderUserId: string
    agent: { email: string }
    customer: { email: string }
}

export function endRelationshipWrites(
    client: Pick<DbClient, "customerRelationship" | "invite" | "accessGrant" | "healthShare" | "activityLog">,
    relationship: EndingRelationship,
    actorUserId: string,
    actorSide: "agent" | "customer"
) {
    const { agentUserId, policyholderUserId } = relationship
    return [
        client.customerRelationship.update({
            where: { id: relationship.id },
            data: { status: "terminated" },
        }),
        // A second, outstanding email must not undo a decline or disconnect.
        client.invite.updateMany({
            where: {
                consumedAt: null,
                expiresAt: { gt: new Date() },
                inviteType: { in: ["signup", "share", "policy_share", "access_grant"] },
                OR: [
                    { inviterUserId: policyholderUserId, inviteeEmail: { equals: relationship.agent.email, mode: "insensitive" } },
                    { inviterUserId: agentUserId, inviteeEmail: { equals: relationship.customer.email, mode: "insensitive" } },
                ],
            },
            data: { expiresAt: new Date() },
        }),
        // Access ends with the relationship, in both directions.
        client.accessGrant.updateMany({
            where: {
                status: "active",
                OR: [
                    { granterUserId: policyholderUserId, granteeUserId: agentUserId },
                    { granterUserId: agentUserId, granteeUserId: policyholderUserId },
                ],
            },
            data: { status: "revoked", revokedAt: new Date() },
        }),
        // A health snapshot the customer shared dies with the relationship too
        // (prevention brief P2) — revoked AND emptied, in the same transaction.
        client.healthShare.updateMany({
            where: { relationshipId: relationship.id, status: "active" },
            data: { status: "revoked", snapshot: Prisma.DbNull, revokedAt: new Date() },
        }),
        client.activityLog.create({
            data: {
                adminUserId: actorUserId,
                adminEmail: "security",
                actionType: "RELATIONSHIP_TERMINATED",
                description: `Relationship ${relationship.id} terminated by the ${actorSide}`,
                metadata: { relationshipId: relationship.id, actorSide },
            },
        }),
    ]
}
