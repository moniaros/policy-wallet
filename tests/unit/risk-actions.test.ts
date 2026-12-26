import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    auth: vi.fn(), relation: vi.fn(), upsert: vi.fn(async (_a: any) => ({})), remove: vi.fn(async (_a: any) => ({ count: 1 })), task: vi.fn(async (_a: any) => ({})), untask: vi.fn(async (_a: any) => ({ count: 1 })),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: mocks.auth }))
vi.mock("@/lib/db", () => ({ db: {
    customerRelationship: { findFirst: mocks.relation }, reviewEntry: { upsert: mocks.upsert, deleteMany: mocks.remove },
    userTask: { upsert: mocks.task, deleteMany: mocks.untask }, $transaction: (work: Promise<unknown>[]) => Promise.all(work),
} }))
import { clearRiskDecision, saveLossFigures, saveRiskDecision } from "@/app/(protected)/protection/risk-actions"
import { exportReceivedReviewEntry, exportReviewEntries } from "@/lib/services/export-review-entries"

const decision = { choice: "reduce" as const, who: "client" as const, note: "", done: false, seen: "protection_gap" }
const figures = { income: 1, savings: null, mortgage: null, loans: null, inputs: {} }
beforeEach(() => {
    vi.clearAllMocks()
    mocks.auth.mockResolvedValue({ dbUser: { id: "agent", roles: "agent", preferredLanguage: "el" } })
    mocks.relation.mockResolvedValue({ id: "r" })
})

describe("writing a risk decision", () => {
    it("refuses a visitor, an unknown risk and a bad date without writing", async () => {
        mocks.auth.mockResolvedValueOnce(null)
        expect((await saveRiskDecision({ riskId: "motor_liability", decision })).success).toBe(false)
        expect((await saveRiskDecision({ riskId: "made_up", decision })).success).toBe(false)
        expect((await saveRiskDecision({ riskId: "motor_liability", decision: { ...decision, due: "2026-02-31" } })).success).toBe(false)
        expect(mocks.upsert).not.toHaveBeenCalled()
    })
    it("lets only an advisor with a living relationship write about a client, for all three actions", async () => {
        mocks.relation.mockResolvedValue(null)
        expect((await saveRiskDecision({ customerId: "client", riskId: "motor_liability", decision })).success).toBe(false)
        expect((await clearRiskDecision({ customerId: "client", riskId: "motor_liability" })).success).toBe(false)
        expect((await saveLossFigures({ customerId: "client", figures })).success).toBe(false)
        expect(mocks.relation).toHaveBeenCalledWith(expect.objectContaining({ where: { agentUserId: "agent", policyholderUserId: "client", status: { notIn: ["inactive", "terminated"] } } }))
        mocks.auth.mockResolvedValue({ dbUser: { id: "other", roles: "policyholder" } })
        mocks.relation.mockResolvedValue({ id: "r" })
        expect((await saveRiskDecision({ customerId: "client", riskId: "motor_liability", decision })).success).toBe(false)
        expect(mocks.upsert).not.toHaveBeenCalled()
        expect(mocks.remove).not.toHaveBeenCalled()
    })
    it("keeps the advisor's row under the advisor, about the client, with a reminder that names nobody", async () => {
        expect((await saveRiskDecision({ customerId: "client", riskId: "motor_liability", decision: { ...decision, due: "2027-01-10" } })).success).toBe(true)
        expect(mocks.upsert.mock.calls[0][0].create).toMatchObject({ userId: "agent", recipientId: "client", key: "client:motor_liability" })
        expect(mocks.task.mock.calls[0][0].create).toMatchObject({ userId: "agent", title: "Επανέλεγχος σχεδίου κινδύνων", actionUrl: "/customers/client/risk#motor_liability" })
    })
    it("drops the reminder when the decision is done", async () => {
        await saveRiskDecision({ riskId: "motor_liability", decision: { ...decision, due: "2027-01-10", done: true } })
        expect(mocks.upsert.mock.calls[0][0].create).toMatchObject({ userId: "agent", recipientId: null, key: "motor_liability" })
        expect(mocks.task).not.toHaveBeenCalled()
        expect(mocks.untask).toHaveBeenCalledOnce()
    })
})

describe("the client's own data export", () => {
    const at = new Date(0)
    it("carries what an advisor decided about them, and still withholds what was only shared", () => {
        const details = { kind: "riskDecision", note: "n" }
        expect(exportReceivedReviewEntry({ kind: "riskDecision", details, createdAt: at, updatedAt: at })).toMatchObject({ details })
        expect(exportReceivedReviewEntry({ kind: "packet", details: { note: "private" }, createdAt: at, updatedAt: at })).not.toHaveProperty("details")
    })
    it("does not tell the advisor that a private note was shared with the client", () => {
        const [entry] = exportReviewEntries([{ kind: "riskDecision", details: {}, policyId: null, createdAt: at, updatedAt: at, attachment: null, recipient: { name: "Χ" } }])
        expect(entry).toMatchObject({ sharedWith: null, about: "Χ" })
    })
})
