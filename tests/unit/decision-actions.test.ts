import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({
    auth: vi.fn(), access: vi.fn(), policy: vi.fn(), upsert: vi.fn(async (_: any) => ({})), create: vi.fn(async (_: any) => ({ id: "new" })), count: vi.fn(async (_: any) => 0),
    update: vi.fn(async (_: any) => ({ count: 1 })), remove: vi.fn(async (_: any) => ({ count: 1 })), task: vi.fn(async (_: any) => ({})), untask: vi.fn(async (_: any) => ({ count: 1 })),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: m.auth }))
vi.mock("@/lib/policy-access", () => ({ getPolicyAccess: m.access }))
vi.mock("@/lib/db", () => ({ db: {
    policy: { findUnique: m.policy }, reviewEntry: { upsert: m.upsert, create: m.create, count: m.count, updateMany: m.update, deleteMany: m.remove },
    userTask: { upsert: m.task, deleteMany: m.untask }, $transaction: (work: Promise<unknown>[]) => Promise.all(work),
} }))
import { removeClaimDecision, saveClaimDecision, saveRenewalDecision } from "@/app/(protected)/wallet/decision-actions"
import { exportReviewEntries } from "@/lib/services/export-review-entries"

const renewal = { end: "2027-06-06", choice: "keep" as const, offers: [], current: { premium: null, excess: null, limit: null }, due: "2027-05-01", note: "" }
const claim = { event: "car" as const, date: "2026-12-20", damage: 900, excess: 300, rise: null, years: 3, choice: "ask" as const, due: "2027-01-05", note: "", done: false }
const writes = () => [m.upsert, m.create, m.update, m.remove, m.task, m.untask].reduce((n, fn) => n + fn.mock.calls.length, 0)

beforeEach(() => {
    vi.clearAllMocks()
    m.auth.mockResolvedValue({ dbUser: { id: "me", roles: "policyholder", preferredLanguage: "el" } })
    m.access.mockResolvedValue({ isOwner: true })
    m.policy.mockResolvedValue({ status: "active", startDate: new Date("2026-06-06T09:00:00Z"), endDate: new Date("2027-06-06T09:00:00Z"), acordData: null })
})

describe("saving a decision", () => {
    it("writes nothing for a visitor", async () => {
        m.auth.mockResolvedValue(null)
        expect([await saveRenewalDecision({ policyId: "p", decision: renewal }), await saveClaimDecision({ policyId: "p", decision: claim }), await removeClaimDecision({ checkId: "c" })].some((r) => r.success)).toBe(false)
        expect(writes()).toBe(0)
    })
    it("writes nothing about a policy somebody else owns, even when it is shared with full rights", async () => {
        m.access.mockResolvedValue({ isOwner: false, canRead: true, canWrite: true })
        expect((await saveRenewalDecision({ policyId: "p", decision: renewal })).success).toBe(false)
        expect((await saveClaimDecision({ policyId: "p", decision: claim })).success).toBe(false)
        expect(writes()).toBe(0)
    })
    it("refuses a decision about a term that is no longer the running one", async () => {
        expect((await saveRenewalDecision({ policyId: "p", decision: { ...renewal, end: "2026-06-06" } })).success).toBe(false)
        expect(writes()).toBe(0)
    })
    it("keeps the decision under its owner, with a reminder that names no policy", async () => {
        expect((await saveRenewalDecision({ policyId: "p", decision: renewal })).success).toBe(true)
        expect(m.upsert.mock.calls[0][0].create).toMatchObject({ userId: "me", policyId: "p", kind: "renewalDecision", key: "p:2027-06-06" })
        expect(m.task.mock.calls[0][0].create).toMatchObject({ userId: "me", title: "Επιστροφή στην απόφαση ανανέωσης", actionUrl: "/wallet/p/renewal" })
    })
    it("drops the reminder when its date is cleared, or the damage is finished", async () => {
        await saveRenewalDecision({ policyId: "p", decision: { ...renewal, due: null } })
        await saveClaimDecision({ policyId: "p", checkId: "c", decision: { ...claim, done: true } })
        expect(m.task).not.toHaveBeenCalled()
        expect(m.untask).toHaveBeenCalledTimes(2)
        expect(m.update.mock.calls[0][0].where).toEqual({ id: "c", userId: "me", policyId: "p", kind: "claimDecision" })
    })
    it("changes and deletes only the person's own check", async () => {
        m.update.mockResolvedValueOnce({ count: 0 })
        expect((await saveClaimDecision({ policyId: "p", checkId: "theirs", decision: claim })).success).toBe(false)
        expect(m.task).not.toHaveBeenCalled()
        await removeClaimDecision({ checkId: "c" })
        expect(m.remove.mock.calls[0][0].where).toEqual({ id: "c", userId: "me", kind: "claimDecision" })
    })
    it("stops at fifty saved checks", async () => {
        m.count.mockResolvedValueOnce(50)
        expect((await saveClaimDecision({ policyId: "p", decision: claim })).success).toBe(false)
        expect(m.create).not.toHaveBeenCalled()
    })
})

it("the owner's data export carries both kinds whole", () => {
    const at = new Date(0)
    for (const [kind, details] of [["renewalDecision", renewal], ["claimDecision", claim]] as const)
        expect(exportReviewEntries([{ kind, details, policyId: "p", createdAt: at, updatedAt: at, attachment: null, recipient: null }])[0]).toMatchObject({ kind, details })
})
