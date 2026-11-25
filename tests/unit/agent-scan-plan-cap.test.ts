/**
 * The agent scan is tied to the agent's PLAN (platform-costs A3).
 *
 * parsePolicyPdfWithGemini was capped only at 45 an hour, for every agent
 * tier — Agent Free included, ~32,000 extractions (~€2,600) a month — with no
 * token reservation. Now: a DAILY cap derived from the plan's published
 * analysis count, counted on the durable AGENT_POLICY_SCANNED rows and
 * checked before the file is read; the agent budget reserved before the
 * call; the spend breaker shedding Agent Free first.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

const scans = vi.hoisted(() => ({ today: 0, spend: 0 }))
vi.mock("@/lib/db", () => ({
    db: {
        activityLog: {
            create: vi.fn(async () => ({})),
            count: vi.fn(async () => scans.today),
        },
        tokenUsage: { aggregate: vi.fn(async () => ({ _sum: { costEur: scans.spend } })) },
    },
}))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/services/customer.service", () => ({ CustomerService: class {} }))
vi.mock("@/lib/services/customer-resolution.service", () => ({ customerResolutionService: { resolveCustomerCandidates: vi.fn() } }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: {} }))
vi.mock("@/lib/email/invite-emails", () => ({ sendPolicyInviteEmail: vi.fn(), sendAiConsentRequestEmail: vi.fn() }))
vi.mock("next/cache", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/cache")>()),
    revalidatePath: vi.fn(),
}))
vi.mock("next/server", () => ({ after: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
const validateUploadFile = vi.fn()
vi.mock("@/lib/security/file-upload", () => ({
    validateUploadFile: (...a: unknown[]) => validateUploadFile(...a),
    sanitizeDisplayName: (s: string) => s,
    REJECTION_MESSAGES: {},
}))
vi.mock("@/lib/ingestion/document-gate", () => {
    const verdict = () => ({
        status: "validated",
        documentType: "insurance_policy",
        detectedBranch: "motor",
        reviewReasons: [],
        evidence: { pageCount: 3 },
        documentHash: "h".repeat(64),
    })
    return {
        validateDocumentForIngestion: vi.fn(async () => verdict()),
        validateDocumentWithLocalText: vi.fn(async () => ({ verdict: verdict(), localText: null })),
        documentKindFor: () => "policy_schedule",
    }
})
const scanProvider = { isAvailable: () => true, getServiceName: () => "mock", extractPolicyData: vi.fn(async () => ({ insurerName: "ΕΘΝΙΚΗ" })) }
vi.mock("@/lib/services/ai/ai-service.factory", () => ({ AIServiceFactory: {}, getAIService: vi.fn(() => scanProvider) }))
vi.mock("@/lib/env", () => ({ env: {} }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/services/ai/runtime-config", () => ({ getAiRuntimeOverrides: vi.fn(async () => ({})) }))
vi.mock("@/lib/services/ai/prompt-overrides", () => ({ getPromptOverrides: vi.fn(async () => ({})), resolveOperatorGuidance: vi.fn() }))
const reserveTokens = vi.fn(async (..._a: unknown[]): Promise<{ allowed: boolean; reason?: string; source?: string }> => ({ allowed: true, source: "subscription" }))
const releaseTokenReservation = vi.fn(async (..._a: unknown[]) => {})
vi.mock("@/lib/token-tracking", () => ({
    canUserUseTokens: vi.fn(),
    reserveTokens: (...a: unknown[]) => reserveTokens(...a),
    releaseTokenReservation: (...a: unknown[]) => releaseTokenReservation(...a),
}))
const plan = vi.hoisted(() => ({ tier: "agent_free", aiAnalysesPerMonth: 5 as number | null }))
vi.mock("@/lib/subscription-entitlements", () => ({
    resolveUserEntitlements: vi.fn(async () => ({ tier: "free", limits: {} })),
    resolveAgentEntitlements: vi.fn(async () => ({ tier: plan.tier, limits: { aiAnalysesPerMonth: plan.aiAnalysesPerMonth } })),
}))

import { db } from "@/lib/db"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { parsePolicyPdfWithGemini } from "@/app/(protected)/agent/actions"
import { agentScanDailyCap } from "@/lib/ai-spend/caps"
import { __resetSpendBreakerCache, DEFAULT_DAILY_SPEND_CEILING } from "@/lib/ai-spend/spend-breaker"
import { DEFAULT_AGENT_ENTITLEMENT_LIMITS } from "@/lib/pricing/plan-defaults"

function scanForm(): FormData {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46])
    const file = new File([bytes], "policy.pdf", { type: "application/pdf" })
    Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer, configurable: true })
    const fd = new FormData()
    fd.append("file", file)
    fd.append("attested", "true")
    return fd
}

beforeEach(() => {
    vi.clearAllMocks()
    __resetSpendBreakerCache()
    vi.stubEnv("GEMINI_API_KEY", "test-key")
    scans.today = 0
    scans.spend = 0
    plan.tier = "agent_free"
    plan.aiAnalysesPerMonth = 5
    reserveTokens.mockResolvedValue({ allowed: true, source: "subscription" })
    validateUploadFile.mockResolvedValue({ ok: true, value: { ext: ".pdf", canonicalMime: "application/pdf", displayName: "policy.pdf" } })
    vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue({
        dbUser: { id: "agent-77", roles: "agent", aiProcessingConsentVersion: "2026-07" },
    } as any)
})

describe("the scan's daily cap is derived from the plan's published analysis count", () => {
    it("a tenth of the count, never under 10: agent_free 10 · starter 10 · pro 15 · agency 40", () => {
        const caps = Object.fromEntries(
            Object.entries(DEFAULT_AGENT_ENTITLEMENT_LIMITS).map(([tier, l]) => [tier, agentScanDailyCap(l.aiAnalysesPerMonth)])
        )
        expect(caps).toEqual({ agent_free: 10, agent_starter: 10, agent_pro: 15, agency: 40 })
        expect(agentScanDailyCap(null)).toBe(40)
    })
})

describe("parsePolicyPdfWithGemini", () => {
    it("under the cap: one provider call, the budget reserved before it and released after", async () => {
        const res = await parsePolicyPdfWithGemini(scanForm())
        expect(res).toMatchObject({ success: true })
        expect(scanProvider.extractPolicyData).toHaveBeenCalledTimes(1)
        expect(reserveTokens).toHaveBeenCalledTimes(1)
        expect(reserveTokens.mock.calls[0]![0]).toBe("agent-77")
        expect(reserveTokens.mock.invocationCallOrder[0]).toBeLessThan(scanProvider.extractPolicyData.mock.invocationCallOrder[0]!)
        expect(releaseTokenReservation).toHaveBeenCalledTimes(1)
    })

    it("at the plan's daily cap: SCAN_DAILY_LIMIT before the file is read — nothing validated, nothing sent, nothing counted", async () => {
        scans.today = agentScanDailyCap(5)
        const res = await parsePolicyPdfWithGemini(scanForm())
        expect(res).toEqual({ success: false, error: "SCAN_DAILY_LIMIT" })
        expect(validateUploadFile).not.toHaveBeenCalled()
        expect(scanProvider.extractPolicyData).not.toHaveBeenCalled()
        expect(db.activityLog.create).not.toHaveBeenCalled()
    })

    it("an Agency plan is not held to Agent Free's cap", async () => {
        plan.tier = "agency"
        plan.aiAnalysesPerMonth = 400
        scans.today = 10
        expect(await parsePolicyPdfWithGemini(scanForm())).toMatchObject({ success: true })
    })

    it("the agent budget refuses: TOKEN_LIMIT_BLOCKED, no provider call, no counted row", async () => {
        reserveTokens.mockResolvedValue({ allowed: false, reason: "monthly_limit_reached" })
        const res = await parsePolicyPdfWithGemini(scanForm())
        expect(res).toEqual({ success: false, error: "TOKEN_LIMIT_BLOCKED" })
        expect(scanProvider.extractPolicyData).not.toHaveBeenCalled()
        expect(db.activityLog.create).not.toHaveBeenCalled()
    })

    it("the spend breaker sheds Agent Free first — and not a paid plan", async () => {
        scans.spend = DEFAULT_DAILY_SPEND_CEILING * 0.7
        expect(await parsePolicyPdfWithGemini(scanForm())).toEqual({ success: false, error: "AI_UNAVAILABLE" })
        expect(validateUploadFile).not.toHaveBeenCalled()

        __resetSpendBreakerCache()
        plan.tier = "agent_pro"
        plan.aiAnalysesPerMonth = 150
        expect(await parsePolicyPdfWithGemini(scanForm())).toMatchObject({ success: true })
    })
})
