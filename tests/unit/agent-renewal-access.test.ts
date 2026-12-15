import { describe, expect, it, vi } from "vitest"
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"

const grants = vi.hoisted(() => vi.fn(async () => [{ scope: "policy:shared" }]))
vi.mock("@/lib/db", () => ({ db: { accessGrant: { findMany: grants } } }))
const agent = { id: "agent-1", roles: "policyholder, agent" }

describe("renewal access", () => {
    it("blocks non-agents before any policy lookup", async () => {
        await expect(visibleRenewalPolicies({ ...agent, roles: "policyholder" })).rejects.toThrow("Forbidden")
        expect(grants).not.toHaveBeenCalled()
    })
    it("requires a current relationship even for specifically granted policies", async () => {
        const scope = await visibleRenewalPolicies(agent)
        expect(grants).toHaveBeenCalledWith(expect.objectContaining({ where: {
            granteeUserId: agent.id, scope: { startsWith: "policy:" }, status: "active",
        } }))
        expect(scope.OR).toMatchObject([{ createdByUserId: agent.id }, { id: { in: ["shared"] } }])
        expect(scope.owner.customerRelationshipsAsCustomer.some).toEqual({
            agentUserId: agent.id, status: { notIn: ["inactive", "terminated"] },
        })
    })
    it("requires an accepted relationship to send reminders", async () => {
        const scope = await visibleRenewalPolicies(agent, true)
        expect(scope.owner.customerRelationshipsAsCustomer.some).toEqual({ agentUserId: agent.id, status: "active" })
    })
})
