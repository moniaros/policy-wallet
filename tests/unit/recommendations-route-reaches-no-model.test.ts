/**
 * GET /api/v1/recommendations reaches no model (platform-costs A5).
 *
 * `?refresh=true&ai_insights=true` ran the gap engine's AI risk profile — a
 * billable call with no token gate, no durable cap and no consumer anywhere in
 * the product. The parameter was removed rather than gated. Behavioural: the
 * route is called WITH the old parameter and must hand the engine no AI flag
 * and return no AI field.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

const runGapEngine = vi.fn(async (..._a: unknown[]) => ({ recommendations: [], syncStats: {}, aiInsights: { leaked: true } }))
vi.mock("@/lib/services/gap-engine", () => ({
    runGapEngine: (...a: unknown[]) => runGapEngine(...a),
    getActiveRecommendations: vi.fn(async () => []),
}))
vi.mock("@/lib/subscription-entitlements", () => ({
    resolveUserEntitlements: vi.fn(async () => ({ tier: "pro", status: "active", limits: { gapAnalysisPerDay: null } })),
}))
vi.mock("@/lib/api-guard", () => ({
    withApiGuard: (_cfg: unknown, handler: (ctx: unknown) => unknown) => (req: Request) =>
        handler({ req, auth: { dbUser: { id: "user-1" } } }),
}))

import { GET } from "@/app/api/v1/recommendations/route"

beforeEach(() => runGapEngine.mockClear())

describe("GET /api/v1/recommendations", () => {
    it("ignores ai_insights=true: the engine is asked for no AI and no AI field is returned", async () => {
        const res = (await (GET as any)(new Request("http://x/api/v1/recommendations?refresh=true&ai_insights=true"))) as Response
        expect(runGapEngine).toHaveBeenCalledTimes(1)
        const opts = runGapEngine.mock.calls[0]![1] as { includeAiInsights?: boolean } | undefined
        expect(opts?.includeAiInsights).not.toBe(true)
        const body = await res.json()
        expect(JSON.stringify(body)).not.toContain("aiInsights")
        expect(JSON.stringify(body)).not.toContain("leaked")
    })
})
