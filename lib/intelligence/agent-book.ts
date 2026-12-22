import "server-only"
import { db } from "@/lib/db"
import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { portfolioTotals } from "./portfolio"

export async function visibleAgencyTotals(agentId: string) {
    const visible = await getAgentPolicyVisibilityWhere(agentId)
    const policies = await db.policy.findMany({
        where: {
            ...visible,
            owner: { customerRelationshipsAsCustomer: { some: liveAgentRelationshipsWhere(agentId) } },
        },
        select: {
            ownerUserId: true,
            insurerName: true,
            policyNumber: true,
            status: true,
            startDate: true,
            endDate: true,
            premiumAmount: true,
            premiumCurrency: true,
            acordData: true,
        },
    })
    return portfolioTotals(policies)
}
