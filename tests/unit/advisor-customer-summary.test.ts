import { it, expect, vi } from "vitest"
import { getAgentPortalData } from "@/lib/services/agent-portal.service"

const findMany = vi.hoisted(() => vi.fn())
vi.mock("@/lib/db", () => ({
    db: {
        customerRelationship: { findMany },
        policy: { count: async () => 0 },
        opportunity: { findMany: async () => [] },
    },
}))
vi.mock("@/lib/agent-visibility", () => ({ liveAgentRelationshipsWhere: (agentUserId: string) => ({ agentUserId }), agentPolicyVisibilityWhere: () => ({}), getGrantedPolicyIds: async () => [] }))
vi.mock("@/lib/gaps/gap-rows", () => ({ readLiveGapRows: async () => [] }))

it("counts pending customers once and keeps a healthy shared policy beyond 30 days in the book", async () => {
    const now = new Date()
    const expiry = new Date(now.getTime() + 75 * 86400000)
    const policy = { status: "active", policyNumber: "QA-1", insurerName: "Example", endDate: expiry, lastAnalyzedAt: now }
    const customer = { id: "owner", aiProcessingConsentVersion: "v1", policiesOwned: [policy] }
    const relationship = { createdAt: now, lastInteractionAt: now, status: "active", activationStatus: "activated", customer }
    findMany.mockResolvedValue([
        relationship,
        { ...relationship, status: "pending_activation", activationStatus: "invited", customer: { ...customer, id: "pending", policiesOwned: [] } },
        { ...relationship, status: "pending_activation", activationStatus: "no_policies", customer: { ...customer, id: "draft", policiesOwned: [] } },
    ])
    const result = await getAgentPortalData("broker")
    expect(findMany.mock.calls[0][0].select.customer.select.policiesOwned.select).toMatchObject({ policyNumber: true, insurerName: true })
    expect(result.stats.pendingInvites).toBe(1)
    expect(result.stats.recommendedFollowUps).toBe(0)
    expect(result.intelligence.owner.nextRenewalDate).toBe(expiry.toISOString())
    expect(result.intelligence.owner.recommendedAction).toBe("all_good")
    expect(result.intelligence.pending.consentStatus).toBe("none")
})
