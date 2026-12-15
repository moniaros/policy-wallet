import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { isAgentRole } from "@/lib/auth/require-agent"
import { NON_LIVE_POLICY_STATUSES } from "@/lib/policy-status"

// A renewal's historic agent ID is never sufficient permission to read it.
export async function visibleRenewalPolicies(user: { id: string; roles: string | null }, contact = false) {
    if (!isAgentRole(user.roles)) throw new Error("Forbidden")
    const relationship = contact ? { agentUserId: user.id, status: "active" } : liveAgentRelationshipsWhere(user.id)
    return {
        ...await getAgentPolicyVisibilityWhere(user.id),
        owner: { customerRelationshipsAsCustomer: { some: relationship } },
        status: { notIn: [...NON_LIVE_POLICY_STATUSES] },
    }
}
