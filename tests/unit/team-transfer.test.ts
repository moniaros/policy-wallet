/** Moving a client hands their file to another person: who may, which clients, and when it refuses. */
import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ membership: vi.fn(), members: vi.fn(), relation: vi.fn(), existing: vi.fn(), relations: vi.fn(), count: vi.fn(), tx: vi.fn(), notify: vi.fn(), max: { value: 100 as number | null } }))
vi.mock("@/lib/notifications", () => ({ sendNotification: m.notify }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveAgentEntitlements: vi.fn(async () => ({ limits: { maxCustomers: m.max.value } })) }))
vi.mock("@/lib/agent-visibility", async (original) => ({ ...(await original<object>()), getVisiblePolicyCountsByOwner: vi.fn(async () => new Map()) }))
vi.mock("@/lib/db", () => {
    const write = vi.fn()
    return { db: {
        tenantMembership: { findFirst: m.membership, findMany: m.members },
        customerRelationship: { findUnique: m.relation, findFirst: m.existing, findMany: m.relations, count: m.count, update: write },
        accessGrant: { updateMany: write }, healthShare: { updateMany: write }, collaborationParticipant: { deleteMany: write },
        opportunity: { updateMany: write }, activityLog: { create: write }, user: { findUnique: vi.fn(async () => ({ name: "New Advisor" })) },
        $transaction: m.tx,
    } }
})
import { getMemberClients, transferCustomer } from "@/lib/services/team.service"

const role = (value: string) => m.membership.mockImplementation(async ({ where }: { where: { userId: string } }) =>
    ["boss", "a1", "a2"].includes(where.userId) ? { id: where.userId, tenantId: "t", role: where.userId === "boss" ? value : "member" } : null)
const customer = { name: "Client", email: "client@example.test", termsVersionAccepted: null, customerRelationshipsAsCustomer: [] }

beforeEach(() => {
    vi.clearAllMocks()
    m.max.value = 100
    role("manager")
    m.members.mockResolvedValue([{ userId: "boss" }, { userId: "a1" }, { userId: "a2" }])
    m.relation.mockResolvedValue({ id: "r1", agentUserId: "a1", policyholderUserId: "c1", status: "active", activationStatus: "activated", customer })
    m.existing.mockResolvedValue(null)
    m.relations.mockResolvedValue([])
    m.count.mockResolvedValue(1)
})

describe("moving a client", () => {
    it("moves them, and never tells the client their new advisor already sees their policies", async () => {
        await transferCustomer("boss", "r1", "a2")
        expect(m.tx).toHaveBeenCalledOnce()
        const told = m.notify.mock.calls.map(([n]) => n).find((n) => n.userId === "c1")
        expect(told.message.en).toContain("only what you share")
    })

    it.each([
        ["an ended relationship", () => m.relation.mockResolvedValue({ id: "r1", agentUserId: "a1", policyholderUserId: "c1", status: "terminated", customer }), "a2"],
        ["a client of another team", () => m.relation.mockResolvedValue({ id: "r1", agentUserId: "stranger", policyholderUserId: "c1", status: "active", customer }), "a2"],
        ["an advisor outside the team", () => {}, "stranger"],
        ["the same advisor", () => {}, "a1"],
        ["an advisor who has, or had, this client", () => m.existing.mockResolvedValue({ id: "old" }), "a2"],
        ["an advisor at the limit of their plan", () => { m.max.value = 1 }, "a2"],
        ["a plain member asking", () => role("member"), "a2"],
    ])("refuses %s before any write", async (_name, arrange, to) => {
        arrange()
        await expect(transferCustomer("boss", "r1", to)).rejects.toThrow()
        expect(m.tx).not.toHaveBeenCalled()
        expect(m.notify).not.toHaveBeenCalled()
    })
})

describe("listing an advisor's clients", () => {
    it("is for the owner and managers, about their own team", async () => {
        await expect(getMemberClients("boss", "stranger")).rejects.toThrow()
        role("member")
        await expect(getMemberClients("boss", "a1")).rejects.toThrow()
        expect(m.relations).not.toHaveBeenCalled()
    })

    it("asks for live relationships only", async () => {
        await getMemberClients("boss", "a1")
        expect(m.relations.mock.calls[0][0].where).toMatchObject({ agentUserId: "a1", status: { notIn: ["inactive", "terminated"] } })
    })
})
