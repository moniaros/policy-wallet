import { beforeEach, describe, expect, it, vi } from "vitest"
import { saveReview } from "@/app/(protected)/renewals/review/actions"
import { taskKey, currentTaskLabels } from "@/lib/agent/review-tasks"

const mock = vi.hoisted(() => ({
    user: { id: "agent", roles: "agent", preferredLanguage: "en" },
    policy: { findFirst: vi.fn(), findMany: vi.fn() },
    userTask: { findFirst: vi.fn(), createMany: vi.fn(), updateMany: vi.fn() },
    members: vi.fn(), membership: vi.fn(),
}))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUser: async () => ({ dbUser: mock.user }) }))
vi.mock("@/lib/db", () => ({ db: { policy: mock.policy, userTask: mock.userTask,
    accessGrant: { findMany: async () => [] }, tenantMembership: { findMany: mock.members } } }))
vi.mock("@/lib/services/team.service", () => ({ getUserTenantMembership: mock.membership }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveAgentEntitlements: async () => ({ limits: { teamMembers: 3 } }) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
const policy = { id: "p1", coverageEndDate: new Date("2027-01-01") }
const request = { policyId: policy.id, expiry: policy.coverageEndDate.toISOString(), action: "schedule" as const, due: "2026-12-20" }
const task = { id: taskKey("agent", policy), creatorUserId: "agent", userId: "agent", type: "renewal_review",
    actionUrl: "/renewals/review?focus=p1", updatedAt: new Date("2026-12-17") }
beforeEach(() => {
    vi.clearAllMocks()
    mock.policy.findFirst.mockResolvedValue(policy)
    mock.membership.mockResolvedValue({ tenantId: "agency", role: "manager" })
    mock.members.mockResolvedValue([{ user: { id: "other", roles: "agent", name: "Colleague", preferredLanguage: "el" } }])
    mock.policy.findMany.mockResolvedValue([])
    mock.userTask.createMany.mockResolvedValue({ count: 1 })
    mock.userTask.updateMany.mockResolvedValue({ count: 1 })
    mock.userTask.findFirst.mockResolvedValue(task)
})
describe("internal renewal assignments", () => {
    it("requires the original period and current access on every save", async () => {
        mock.policy.findFirst.mockResolvedValue(null)
        expect(await saveReview(request)).toBe(false)
        expect(mock.policy.findFirst.mock.calls[0][0].where).toMatchObject({ id: "p1", coverageEndDate: policy.coverageEndDate })
        expect(mock.userTask.createMany).not.toHaveBeenCalled()
    })
    it("rejects invalid dates and a team member who cannot independently access the policy", async () => {
        expect(await saveReview({ ...request, due: "2026-02-30" })).toBe(false)
        expect(await saveReview({ ...request, reviewer: "other" })).toBe(false)
        expect(mock.userTask.createMany).not.toHaveBeenCalled()
    })
    it("restricts delegation to active managers with a visible recipient and creates one task per cycle", async () => {
        mock.policy.findMany.mockResolvedValue([policy])
        mock.membership.mockResolvedValueOnce({ tenantId: "agency", role: "member" })
        expect(await saveReview({ ...request, reviewer: "other" })).toBe(false)
        expect(await saveReview({ ...request, reviewer: "other" })).toBe(true)
        expect(mock.members.mock.calls[0][0].where).toMatchObject({ tenantId: "agency", status: "active" })
        expect(mock.userTask.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true,
            data: [{ id: task.id, userId: "other", creatorUserId: "agent", status: "pending", actionUrl: task.actionUrl }] })
    })
    it("rejects stale edits, completes and reopens with optimistic concurrency", async () => {
        const edit = { ...request, taskId: task.id, version: task.updatedAt.toISOString() }
        expect(await saveReview({ ...edit, version: new Date("2026-10-01").toISOString() })).toBe(false)
        expect(await saveReview({ ...edit, action: "complete" })).toBe(false)
        expect(await saveReview({ ...edit, action: "complete", decision: "verified" })).toBe(true)
        expect(await saveReview({ ...edit, action: "reopen" })).toBe(true)
        expect(mock.userTask.updateMany.mock.calls[0][0]).toMatchObject({ where: { updatedAt: task.updatedAt }, data: { status: "completed", description: "Figures checked" } })
        expect(mock.userTask.updateMany.mock.calls[1][0].data).toMatchObject({ status: "pending", completedAt: null })
    })
    it("hides expired assignments after coverage rolls forward or access ends", async () => {
        expect((await currentTaskLabels(mock.user, [task])).size).toBe(0)
        mock.policy.findMany.mockResolvedValue([{ ...policy, coverageEndDate: new Date("2028-01-01") }])
        expect((await currentTaskLabels(mock.user, [task])).size).toBe(0)
    })
})
