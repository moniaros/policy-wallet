import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Security scan 2026-12-22. The policy REST routes let a caller do what the
 * app's own screens refuse: create past the plan's limit, delete with edit
 * rights only, and bring a deleted policy back into a full plan.
 */
const m = vi.hoisted(() => ({
    canUserAddPolicy: vi.fn(), place: vi.fn(), create: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn(), access: vi.fn(),
}))
vi.mock("@/lib/api-auth", () => ({ requireApiUser: vi.fn(async () => ({ auth: { dbUser: { id: "u1", email: "u1@example.gr", roles: "policyholder" } } })) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/subscription-limits", () => ({ canUserAddPolicy: m.canUserAddPolicy }))
vi.mock("@/lib/policy-quota", () => ({ policyPlaceAvailable: m.place }))
vi.mock("@/lib/policy-access", () => ({ getPolicyAccess: m.access }))
vi.mock("@/lib/services/gap-engine", () => ({ refreshProtectionScore: vi.fn(async () => undefined) }))
vi.mock("@/lib/db", () => {
    const policy = { create: m.create, updateMany: m.updateMany, findUnique: m.findUnique }
    return { db: { policy, activityLog: { create: vi.fn() }, $transaction: (fn: (tx: unknown) => unknown) => fn({ policy }) } }
})

import { POST } from "@/app/api/v1/policies/route"
import { PATCH } from "@/app/api/v1/policies/[id]/route"

const call = (method: string, body: unknown) =>
    new Request("http://localhost/api/v1/policies", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
const policy = {
    policyNumber: "A1", insurerName: "X", lineOfBusiness: "motor",
    startDate: "2026-01-01T00:00:00Z", endDate: "2027-01-01T00:00:00Z",
}
const patch = (body: unknown) => (PATCH as any)(call("PATCH", body), { params: Promise.resolve({ id: "p1" }) }) as Promise<Response>

beforeEach(() => {
    vi.clearAllMocks()
    m.canUserAddPolicy.mockResolvedValue({ allowed: true, limit: 1 })
    m.place.mockResolvedValue(true)
    m.create.mockResolvedValue({ id: "p1", policyNumber: "A1" })
    m.access.mockResolvedValue({ exists: true, canRead: true, canWrite: true, canDelete: false })
    m.updateMany.mockResolvedValue({ count: 1 })
    m.findUnique.mockResolvedValue({ id: "p1" })
})

describe("POST /api/v1/policies", () => {
    it("refuses a policy the plan has no place for", async () => {
        m.canUserAddPolicy.mockResolvedValue({ allowed: false, limit: 1 })
        const res = await (POST as any)(call("POST", policy))
        expect(res.status).toBe(403)
        expect((await res.json()).error.code).toBe("POLICY_LIMIT_REACHED")
        expect(m.create).not.toHaveBeenCalled()
    })

    it("refuses when another request took the last place", async () => {
        m.place.mockResolvedValue(false)
        expect((await (POST as any)(call("POST", policy))).status).toBe(403)
        expect(m.create).not.toHaveBeenCalled()
    })

    it("stores a policy the plan has room for", async () => {
        expect((await (POST as any)(call("POST", policy))).status).toBe(200)
        expect(m.create).toHaveBeenCalledOnce()
    })
})

describe("PATCH /api/v1/policies/[id]", () => {
    it("is not a way to delete with edit rights", async () => {
        const res = await patch({ status: "deleted" })
        expect(res.status).toBe(400)
        expect((await res.json()).error.code).toBe("VALIDATION_ERROR")
        expect(m.updateMany).not.toHaveBeenCalled()
    })

    it("does not bring a deleted policy back", async () => {
        m.updateMany.mockResolvedValue({ count: 0 })
        expect((await patch({ status: "active" })).status).toBe(404)
        expect(m.updateMany.mock.calls[0][0].where).toEqual({ id: "p1", status: { not: "deleted" } })
    })

    it("still edits a live policy", async () => {
        expect((await patch({ insurerName: "Y" })).status).toBe(200)
        expect(m.updateMany.mock.calls[0][0].data).toEqual({ insurerName: "Y" })
    })
})
