import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
    reapStaleRuns: vi.fn(async () => 0),
    createRun: vi.fn(async () => ({ id: "run-1", status: "queued" })),
    policy: { findUnique: vi.fn(), findMany: vi.fn() },
    policyAnalysisRun: { findFirst: vi.fn(async () => null) },
}))
vi.mock("@/lib/db", () => ({ db: { policy: h.policy, policyAnalysisRun: h.policyAnalysisRun } }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/jobs/run-record", () => ({
    withJobRun: async (_name: string, body: () => Promise<unknown>) => ({ result: await body(), paused: false }),
}))
vi.mock("@/lib/api-auth", () => ({ requireApiUser: vi.fn(async () => ({ auth: { dbUser: { id: "u1", preferredLanguage: "el" } } })) }))
vi.mock("@/lib/services/analysis/analysis-queue", () => ({ enqueueAnalysisRun: vi.fn(async () => true) }))
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({
    PolicyAnalysisOrchestratorService: class {
        reapStaleRuns = h.reapStaleRuns
        createRun = h.createRun
    },
}))

import { POST } from "@/app/api/v1/jobs/process-policy/route"

const process = () => POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ policyId: "p1" }) }))

beforeEach(() => {
    vi.clearAllMocks()
    h.policy.findMany.mockResolvedValue([{ id: "p1" }])
})

/** Any signed-in customer may call this route; it used to fail stale runs of everybody. */
describe("process-policy fails only stale runs of the caller's own policy", () => {
    it("reaps nothing for a policy that is not theirs", async () => {
        h.policy.findUnique.mockResolvedValue({ id: "p1", ownerUserId: "someone-else" })
        expect((await process()).status).toBe(403)
        expect(h.reapStaleRuns).not.toHaveBeenCalled()
        expect(h.createRun).not.toHaveBeenCalled()
    })

    it("limits the reap to that one policy", async () => {
        h.policy.findUnique.mockResolvedValue({ id: "p1", ownerUserId: "u1" })
        expect((await process()).status).toBe(200)
        expect(h.policy.findMany.mock.calls[0][0].where).toMatchObject({ ownerUserId: "u1", id: { in: ["p1"] } })
        expect(h.reapStaleRuns).toHaveBeenCalledOnce()
        expect(h.reapStaleRuns.mock.calls[0]).toEqual([expect.objectContaining({ policyIds: ["p1"] })])
        expect(h.createRun).toHaveBeenCalledOnce()
    })
})
