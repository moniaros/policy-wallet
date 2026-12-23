import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { getVisiblePolicyCountsByOwner } from "@/lib/agent-visibility"
import { db } from "@/lib/db"

export interface ConnectedClient {
    relationshipId: string
    name: string
}

/** Clients who have accepted this advisor: the only ones a request can be sent to. */
export async function getConnectedClients(agentId: string): Promise<ConnectedClient[]> {
    const relationships = await db.customerRelationship.findMany({
        where: { agentUserId: agentId, status: "active" },
        select: {
            id: true,
            agentUserId: true,
            activationStatus: true,
            customer: { select: { id: true, name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } },
        },
        orderBy: { lastInteractionAt: "desc" },
    })
    const counts = await getVisiblePolicyCountsByOwner(agentId, relationships.map((r) => r.customer.id))
    return relationships.map(({ id, customer, ...relationship }) => ({
        relationshipId: id,
        name: presentCustomerIdentity(relationship, customer, counts.get(customer.id) ?? 0).name,
    }))
}
