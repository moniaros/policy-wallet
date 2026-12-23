/**
 * Three agent actions wrote whatever the browser sent into rows another person
 * reads or a report is computed from. Each refuses before any write.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ renewal: vi.fn(), renewalMany: vi.fn(), relation: vi.fn(), notify: vi.fn(), task: vi.fn(), opp: vi.fn(), tx: vi.fn(), profile: vi.fn(), profileFind: vi.fn() }))
const me = { id: "agent-1", email: "a@example.test", roles: "agent" }
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn(async () => ({ dbUser: me })), getAuthenticatedUser: vi.fn(async () => ({ dbUser: me })) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock("@/lib/notifications", () => ({ sendNotification: m.notify, notifyCounterparty: m.notify }))
vi.mock("@/lib/services/ai/ai-service.factory", () => ({ getAIService: vi.fn(), AIServiceFactory: {} }))
vi.mock("@/lib/agent/renewal-access", () => ({ visibleRenewalPolicies: vi.fn(async () => ({})) }))
vi.mock("@/lib/db", () => ({ db: {
    policyRenewal: { findFirst: m.renewal, findUnique: m.renewal, updateMany: m.renewalMany, update: vi.fn() },
    customerRelationship: { findFirst: m.relation, update: vi.fn() },
    userTask: { create: m.task, updateMany: vi.fn(async () => ({ count: 0 })) }, opportunity: { findUnique: m.opp }, agentProfile: { upsert: m.profile, findUnique: m.profileFind },
    $transaction: m.tx,
} }))

beforeEach(() => {
    vi.clearAllMocks()
    m.renewal.mockResolvedValue({ id: "r1", policyId: "p1", status: "pending", policy: { id: "p1", ownerUserId: "c1", policyNumber: "1", insurerName: "X", createdByUserId: me.id } })
    m.renewalMany.mockResolvedValue({ count: 1 })
    m.relation.mockResolvedValue({ id: "rel" })
    m.task.mockResolvedValue({ id: "t1" })
    m.opp.mockResolvedValue({ relationshipId: null, status: "open", relationship: { agentUserId: me.id } })
})

describe("renewal outcome", () => {
    it("refuses an outcome the form does not offer", async () => {
        const { updateRenewalOutcome } = await import("@/app/(protected)/renewals/actions")
        expect(await updateRenewalOutcome("r1", { outcome: "won" } as never)).toMatchObject({ success: false })
        expect(m.renewalMany).not.toHaveBeenCalled()
    })

    it("tells the client once: a renewal already closed is refused without a message", async () => {
        const { updateRenewalOutcome } = await import("@/app/(protected)/renewals/actions")
        expect(await updateRenewalOutcome("r1", { outcome: "lapsed" })).toMatchObject({ success: true })
        expect(m.notify).toHaveBeenCalledOnce()
        m.renewalMany.mockResolvedValue({ count: 0 })
        expect(await updateRenewalOutcome("r1", { outcome: "lapsed" })).toMatchObject({ success: false, error: "ALREADY_RECORDED" })
        expect(m.notify).toHaveBeenCalledOnce()
    })

    it("does not message someone who never accepted this advisor", async () => {
        m.relation.mockResolvedValue(null)
        const { updateRenewalOutcome } = await import("@/app/(protected)/renewals/actions")
        expect(await updateRenewalOutcome("r1", { outcome: "lapsed" })).toMatchObject({ success: true })
        expect(m.notify).not.toHaveBeenCalled()
    })
})

describe("tasks, opportunities and rates", () => {
    it("creates no task without a sensible title, type, priority or date", async () => {
        const { createUserTask } = await import("@/app/(protected)/tasks/taskActions")
        const good = { userId: me.id, title: "Call" }
        for (const bad of [{ title: " " }, { title: "x".repeat(201) }, { type: "admin" }, { priority: "urgent" }, { dueDate: "soon" }]) {
            expect((await createUserTask({ ...good, ...bad })).success).toBe(false)
        }
        expect(m.task).not.toHaveBeenCalled()
        expect((await createUserTask(good)).success).toBe(true)
    })

    it("moves an opportunity only to a stage that exists, on a real date", async () => {
        const { updateOpportunityStatus } = await import("@/app/(protected)/agent/actions")
        expect(await updateOpportunityStatus("o1", "sold" as never)).toEqual({ error: "VALIDATION_ERROR" })
        expect(await updateOpportunityStatus("o1", "contacted", "", "not-a-date")).toEqual({ error: "VALIDATION_ERROR" })
        expect(m.tx).not.toHaveBeenCalled()
        expect(await updateOpportunityStatus("o1", "contacted", "", "")).toEqual({ success: true })
    })

    it("stores commission rates between 0 and 100 only", async () => {
        const { updateAgentProfile } = await import("@/app/(protected)/agent/actions")
        for (const commissionRates of [{ motor: 101 }, { motor: -1 }, { motor: "15" }, { motor: Number.NaN }]) {
            expect(await updateAgentProfile({ commissionRates: commissionRates as never })).toEqual({ error: "VALIDATION_ERROR" })
        }
        expect(m.profile).not.toHaveBeenCalled()
        expect(await updateAgentProfile({ commissionRates: { motor: 15 } })).toEqual({ success: true })
    })
})
