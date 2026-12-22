import type { Prisma } from "@prisma/client"
import { liveAgentRelationshipsWhere } from "@/lib/agent-visibility"

/**
 * An advisor plan's customer limit (`canAgentAddCustomer`) at the moment of
 * writing, inside the writer's transaction, as `policyPlaceAvailable` does for
 * policies. The row lock makes parallel requests take turns: each of them had passed the
 * early read before any of them wrote (security scan 2026-12-22).
 */
export async function customerPlacesAvailable(
    tx: Prisma.TransactionClient,
    agentId: string,
    limit: number | null | undefined,
    adding: number,
): Promise<boolean> {
    if (limit == null) return true
    await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${agentId} FOR UPDATE`
    return await tx.customerRelationship.count({ where: liveAgentRelationshipsWhere(agentId) }) + adding <= limit
}
