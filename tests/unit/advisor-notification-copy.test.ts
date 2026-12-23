/** What an advisor is told about a client: which client, in their own words, and never the client's private reason. */
import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ relation: vi.fn(), emit: vi.fn(), visible: { value: 0 } }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: m.emit }))
vi.mock("@/lib/agent-visibility", async (original) => ({
    ...(await original<object>()),
    getVisiblePolicyCountsByOwner: vi.fn(async () => new Map([["client", m.visible.value]])),
}))
vi.mock("@/lib/db", () => ({
    db: new Proxy({} as Record<string, unknown>, {
        get: (_t, model) =>
            model === "customerRelationship"
                ? { findFirst: m.relation }
                : { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], count: async () => 0 },
    }),
}))
import { orchestrate } from "@/lib/notifications/orchestrator"
import { NOTIFICATION_EVENTS } from "@/lib/notifications/registry"

const divorce = { el: "Διαζύγιο", en: "Divorce" }
const send = () => orchestrate({ event: "scheduled_review_due", subjectUserId: "client", title: divorce, message: divorce, dedupeKey: "k" })
const to = (userId: string) => m.emit.mock.calls.map(([p]) => p).find((p) => p.userId === userId)

beforeEach(() => {
    vi.clearAllMocks()
    m.visible.value = 0
    m.emit.mockResolvedValue({ written: 1, delivered: ["in_app"], deferred: [], skipped: [], failed: [], deduped: false })
    m.relation.mockResolvedValue({
        agentUserId: "advisor",
        activationStatus: "activated",
        customer: { name: "Test Client", email: "typed@example.test", termsVersionAccepted: "1", customerRelationshipsAsCustomer: [] },
    })
})

describe("a review opened for a client", () => {
    it("names the client to the advisor, links to their record and leaves the reason out", async () => {
        await send()
        const advisor = to("advisor")
        expect(advisor.title.en).toBe("Cover review: Test Client")
        expect(advisor).toMatchObject({ relatedObjectType: "customer", relatedObjectId: "client" })
        expect(JSON.stringify(advisor)).not.toMatch(/Divorce|Διαζύγιο/)
        expect(to("client").title).toEqual(divorce)
    })

    it("shows the typed address, not the name, for a client who has not accepted", async () => {
        m.relation.mockResolvedValue({ ...(await m.relation()), activationStatus: "invited" })
        await send()
        expect(JSON.stringify(to("advisor"))).not.toContain("Test Client")
        expect(to("advisor").title.en).toContain("typed")
    })

    it("asks only for relationships that have not ended", async () => {
        await send()
        expect(m.relation.mock.calls[0][0].where.status).toEqual({ notIn: ["inactive", "terminated"] })
    })
})

const lacksAdvisorCopy = (events: Record<string, { recipients: readonly string[]; advisorCopy?: { title: { el: string; en: string } } }>) =>
    Object.entries(events)
        .filter(([, d]) => d.recipients.includes("owner") && d.recipients.includes("advisor"))
        .filter(([, d]) => !d.advisorCopy?.title.el.includes("{client}") || !d.advisorCopy.title.en.includes("{client}"))
        .map(([key]) => key)

describe("every event that reaches both the client and the advisor", () => {
    it("has advisor text that names the client", () => {
        const live = Object.fromEntries(Object.entries(NOTIFICATION_EVENTS).filter(([, d]) => d.status === "live"))
        expect(lacksAdvisorCopy(live)).toEqual([])
    })

    it("the check catches an event without it", () => {
        expect(lacksAdvisorCopy({ probe: { recipients: ["owner", "advisor"] } })).toEqual(["probe"])
    })
})
