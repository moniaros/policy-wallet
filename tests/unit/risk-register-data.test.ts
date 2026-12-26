import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ relations: vi.fn(), profiles: vi.fn(async (_a: any) => [] as any[]), policies: vi.fn(async (_a: any) => [] as any[]), entries: vi.fn(async (_a: any) => [] as any[]) }))
vi.mock("@/lib/db", () => ({ db: {
    customerRelationship: { findMany: m.relations, count: vi.fn(async () => 2) }, policyholderProfile: { findMany: m.profiles },
    policy: { findMany: m.policies }, reviewEntry: { findMany: m.entries },
} }))
vi.mock("@/lib/agent-visibility", async (original) => ({ ...(await original<object>()), getAgentPolicyVisibilityWhere: vi.fn(async () => ({ OR: ["visible"] })) }))
import { loadRegister } from "@/lib/risk/register-data"

const relation = (id: string, activationStatus: string) => ({
    policyholderUserId: id, agentUserId: "agent", activationStatus,
    customer: { name: "Όνομα", email: `${id}@example.test`, phoneNumber: "+302100000000", termsVersionAccepted: "1", customerRelationshipsAsCustomer: [] },
})
beforeEach(() => { vi.clearAllMocks(); m.relations.mockResolvedValue([relation("yes", "activated"), relation("no", "invited")]) })

describe("reading the whole book", () => {
    it("asks for living relationships, for consented profiles only, and for visible policies only", async () => {
        await loadRegister("agent", "el")
        expect(m.relations.mock.calls[0][0].where).toMatchObject({ agentUserId: "agent", status: { notIn: ["inactive", "terminated"] } })
        expect(m.profiles.mock.calls[0][0].where).toEqual({ userId: { in: ["yes"] } })
        expect(m.policies.mock.calls[0][0].where).toMatchObject({ OR: ["visible"], ownerUserId: { in: ["yes", "no"] } })
        expect(m.entries.mock.calls[0][0].where).toMatchObject({ userId: "agent" })
    })
    it("keeps a client who has not accepted in the register, marked, and without a phone", async () => {
        const { clients, failed } = await loadRegister("agent", "el")
        expect(failed).toBe(0)
        expect(clients.map((c) => [c.id, c.shared, c.phone !== null])).toEqual([["yes", true, true], ["no", false, false]])
    })
})
