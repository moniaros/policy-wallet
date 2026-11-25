/**
 * The daily protection-score refresh recomputes only wallets someone uses.
 *
 * For months its header said "users active in the last 90 days with at least
 * one policy" while the query selected every stale score, so the gap engine
 * ran every night for accounts nobody opens (platform-costs-2026-11-25 B14).
 * A dormant user loses nothing: `getProtectionScore` recomputes a stale score
 * when it is read.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const findMany = vi.fn()
const runGapEngine = vi.fn()
vi.mock("@/lib/db", () => ({ db: { protectionScore: { findMany: (...a: unknown[]) => findMany(...a) } } }))
vi.mock("@/lib/services/gap-engine", () => ({ runGapEngine: (...a: unknown[]) => runGapEngine(...a) }))
vi.mock("@/lib/jobs/run-record", () => ({
    withJobRun: async (_name: string, fn: () => Promise<unknown>) => ({ result: await fn(), paused: false }),
}))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/api-auth", () => ({ requireApiUser: vi.fn() }))

import { POST } from "@/app/api/v1/jobs/protection-score-refresh/route"

beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = "test-secret"
    findMany.mockResolvedValue([{ userId: "u1" }])
    runGapEngine.mockResolvedValue({})
})

describe("protection-score-refresh selects only wallets in use", () => {
    it("asks for stale scores of users active in the last 90 days who hold a policy", async () => {
        const now = Date.now()
        const res = await POST(new Request("http://x/api/v1/jobs/protection-score-refresh", { method: "POST", headers: { "x-cron-secret": "test-secret" } }))
        expect(res.status).toBe(200)
        const where = findMany.mock.calls[0]![0].where
        expect(where.computedAt.lt).toBeInstanceOf(Date)
        const activeSince: Date = where.user.lastActiveAt.gte
        const days = (now - activeSince.getTime()) / 86_400_000
        expect(days).toBeGreaterThan(89.9)
        expect(days).toBeLessThan(90.1)
        expect(where.user.policiesOwned).toEqual({ some: { status: { not: "deleted" } } })
        expect(runGapEngine).toHaveBeenCalledWith("u1", { trigger: "cron" })
    })
})
