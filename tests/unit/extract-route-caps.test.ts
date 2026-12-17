/**
 * POST /api/policies/extract — the bulk quick parse has a monthly bound tied to
 * what can still be saved (platform-costs A2, A6, A8).
 *
 * The route never creates a policy, so the policy cap never stopped someone who
 * kept extracting without saving; its only volume cap was 30 a DAY (~900 a
 * month on a Free account, ~€74). It now refuses — before the body is read —
 * once the rolling 30-day count reaches 2 × (places left on the plan) + 5, the
 * month's extraction count is used, or the spend breaker sheds the tier; and it
 * reserves the payer's tokens around the call.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

const counts = vi.hoisted(() => ({ byAction: {} as Record<string, number> }))
vi.mock("@/lib/db", () => ({
    db: {
        user: { findUnique: vi.fn(async () => ({ aiProcessingConsentVersion: "2026-07" })) },
        activityLog: {
            count: vi.fn(async ({ where }: any) => {
                const types: string[] = typeof where.actionType === "string" ? [where.actionType] : where.actionType.in
                return types.reduce((sum, t) => sum + (counts.byAction[t] ?? 0), 0)
            }),
            create: vi.fn(async () => ({ id: "log-1" })),
        },
        tokenUsage: { aggregate: vi.fn(async () => ({ _sum: { costEur: 0 } })) },
    },
}))
vi.mock("@/lib/api-guard", () => ({
    withApiGuard: (_cfg: unknown, handler: (ctx: unknown) => unknown) => (req: Request) =>
        handler({ req, auth: { dbUser: { id: "user-1" } } }),
}))
const canUserAddPolicy = vi.fn(async (..._a: unknown[]) => ({ allowed: true, current: 0, limit: 3 }))
vi.mock("@/lib/subscription-limits", () => ({ canUserAddPolicy: (...a: unknown[]) => canUserAddPolicy(...a) }))
const plan = vi.hoisted(() => ({ tier: "plus" }))
vi.mock("@/lib/subscription-entitlements", () => ({
    resolveUserEntitlements: vi.fn(async () => ({ tier: plan.tier, limits: { policies: 3 } })),
}))
vi.mock("@/lib/journey/conversion-events", () => ({ recordConversionEvent: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
const extractPolicyData = vi.fn()
vi.mock("@/lib/services/ai", () => ({ getAIService: vi.fn(() => ({ isAvailable: () => true, extractPolicyData })) }))
const reserveTokens = vi.fn(async (..._a: unknown[]) => ({ allowed: true, source: "subscription" }))
vi.mock("@/lib/token-tracking", () => ({
    reserveTokens: (...a: unknown[]) => reserveTokens(...a),
    releaseTokenReservation: vi.fn(async () => {}),
}))

import { POST } from "@/app/api/policies/extract/route"
import { EXTRACTION_ACTIONS, extractRouteWindowCap, MONTHLY_EXTRACTION_CAP } from "@/lib/ai-spend/caps"
import { __resetSpendBreakerCache } from "@/lib/ai-spend/spend-breaker"

/** A request whose body read is observable. */
function request() {
    const req = new Request("http://x/api/policies/extract", { method: "POST" })
    const formData = vi.fn(async () => new FormData())
    Object.defineProperty(req, "formData", { value: formData })
    return { req, formData }
}

beforeEach(() => {
    vi.clearAllMocks()
    __resetSpendBreakerCache()
    plan.tier = "plus"
    counts.byAction = {}
    canUserAddPolicy.mockResolvedValue({ allowed: true, current: 0, limit: 3 })
})

describe("the 30-day window is sized from the places left on the plan", () => {
    it("free, empty wallet: 11; one place left: 7; plus: 25; Family: 55", () => {
        expect(extractRouteWindowCap(3, 0)).toBe(11)
        expect(extractRouteWindowCap(3, 2)).toBe(7)
        expect(extractRouteWindowCap(3, 9)).toBe(5)
        expect(extractRouteWindowCap(10, 0)).toBe(25)
        expect(extractRouteWindowCap(25, 0)).toBe(55)
    })
})

describe("POST /api/policies/extract refuses over a cap BEFORE the body is read", () => {
    it("at the window cap: EXTRACTION_LIMIT_REACHED, body unread, provider not called", async () => {
        counts.byAction[EXTRACTION_ACTIONS.bulk] = extractRouteWindowCap(3, 0)
        const { req, formData } = request()
        const res = (await (POST as any)(req)) as Response
        expect(res.status).toBe(429)
        expect((await res.json()).code).toBe("EXTRACTION_LIMIT_REACHED")
        expect(formData).not.toHaveBeenCalled()
        expect(extractPolicyData).not.toHaveBeenCalled()
        expect(reserveTokens).not.toHaveBeenCalled()
    })

    it("Free cannot spend its single extraction on the bulk endpoint", async () => {
        plan.tier = "free"
        const { req, formData } = request()
        expect((await (POST as any)(req)).status).toBe(403)
        expect(formData).not.toHaveBeenCalled()
        expect(extractPolicyData).not.toHaveBeenCalled()
    })

    it("the window follows the wallet: one place left caps at 7, not 11", async () => {
        canUserAddPolicy.mockResolvedValue({ allowed: true, current: 2, limit: 3 })
        counts.byAction[EXTRACTION_ACTIONS.bulk] = 7
        const { req, formData } = request()
        expect((await ((POST as any)(req) as Promise<Response>)).status).toBe(429)
        expect(formData).not.toHaveBeenCalled()
    })

    it("the month's extraction count, whichever path spent it", async () => {
        counts.byAction[EXTRACTION_ACTIONS.basic] = MONTHLY_EXTRACTION_CAP.plus
        const { req, formData } = request()
        const res = (await (POST as any)(req)) as Response
        expect((await res.json()).code).toBe("EXTRACTION_LIMIT_REACHED")
        expect(formData).not.toHaveBeenCalled()
    })

    it("under the caps, the body IS read (the refusal above is the cap, not a broken route)", async () => {
        counts.byAction[EXTRACTION_ACTIONS.bulk] = 1
        const { req, formData } = request()
        const res = (await (POST as any)(req)) as Response
        expect(formData).toHaveBeenCalledTimes(1)
        // An empty form: FILE_EMPTY, long before any provider.
        expect((await res.json()).code).toBe("FILE_EMPTY")
        expect(extractPolicyData).not.toHaveBeenCalled()
    })
})
