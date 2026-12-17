/**
 * The free/Plus basic extraction has an upper bound (platform-costs A1, A6, A8).
 *
 * retryPolicyAnalysis, triggerOnboardingAnalysis and addRenewalDocument all
 * reach `extractBasicSummary`, which until Nov 2026 cached nothing, reserved
 * nothing, locked nothing and counted nothing in production — one scripted
 * loop was ~€42k a month. These cases run the REAL orchestrator over an
 * in-memory database and a counting provider:
 *
 *   - called twice → ONE provider call; the second never reads the document;
 *   - two at once → ONE provider call; the other reports `in_progress`;
 *   - over the daily cap, over the monthly count, over the token budget or
 *     under the spend breaker → a refusal before the document is read, the
 *     policy KEPT and stamped with the code the wallet says in Greek.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

// ── An in-memory slice of the database ──────────────────────────────────
type Row = Record<string, any>
const state = vi.hoisted(() => ({
    policy: null as Row | null,
    docs: [] as Row[],
    logs: [] as Row[],
    seq: 0,
    spend: 0 as number | Error,
}))

function matchesAction(row: Row, actionType: any): boolean {
    if (typeof actionType === "string") return row.actionType === actionType
    if (actionType?.in) return actionType.in.includes(row.actionType)
    return true
}
function logWhere(where: any) {
    return state.logs.filter(
        (r) =>
            (!where?.adminUserId || r.adminUserId === where.adminUserId) &&
            matchesAction(r, where?.actionType) &&
            (!where?.timestamp?.gte || r.timestamp >= where.timestamp.gte)
    )
}

vi.mock("@/lib/db", () => ({
    db: {
        policy: {
            findUnique: vi.fn(async () => (state.policy ? { ...state.policy, documents: state.docs.map((d) => ({ ...d })) } : null)),
            update: vi.fn(async ({ data }: any) => {
                Object.assign(state.policy!, data)
                return state.policy
            }),
        },
        policyDocument: {
            findFirst: vi.fn(async ({ where }: any) => {
                const d = state.docs.find(
                    (x) =>
                        x.policyId === where.policyId &&
                        x.documentHash === where.documentHash &&
                        (!where.id || x.id === where.id) &&
                        x.extractedAt
                )
                return d ? { extractionCache: d.extractionCache, extractedAt: d.extractedAt } : null
            }),
            updateMany: vi.fn(async ({ where, data }: any) => {
                const hit = state.docs.filter(
                    (x) =>
                        x.policyId === where.policyId &&
                        (!where.documentHash || x.documentHash === where.documentHash) &&
                        (!where.processingStatus || x.processingStatus === where.processingStatus)
                )
                hit.forEach((x) => Object.assign(x, data))
                return { count: hit.length }
            }),
        },
        subscription: { findFirst: vi.fn(async () => null) },
        user: { updateMany: vi.fn(async () => ({ count: 1 })), findUnique: vi.fn(async () => ({ aiProcessingConsentVersion: "2026-07" })) },
        accessGrant: { findMany: vi.fn(async () => []) },
        customerRelationship: { findFirst: vi.fn(async () => null) },
        activityLog: {
            create: vi.fn(async ({ data }: any) => {
                const row = { id: `log-${String(++state.seq).padStart(4, "0")}`, timestamp: new Date(Date.now() + state.seq), ...data }
                state.logs.push(row)
                return { id: row.id }
            }),
            count: vi.fn(async ({ where }: any) => logWhere(where).length),
            findMany: vi.fn(async ({ where }: any) =>
                logWhere(where).sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
            ),
            update: vi.fn(async ({ where, data }: any) => Object.assign(state.logs.find((r) => r.id === where.id)!, data)),
            delete: vi.fn(async ({ where }: any) => {
                state.logs = state.logs.filter((r) => r.id !== where.id)
            }),
        },
        tokenUsage: {
            findFirst: vi.fn(async () => null),
            aggregate: vi.fn(async () => {
                if (state.spend instanceof Error) throw state.spend
                return { _sum: { costEur: state.spend } }
            }),
        },
    },
}))
vi.mock("next/cache", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/cache")>()),
    revalidatePath: vi.fn(),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock("@/lib/env", () => ({
    env: {
        GEMINI_MODEL_CLARITY_ANALYSIS: "gemini-test",
        GEMINI_MODEL_EXTRACTION: "gemini-test",
        GEMINI_MODEL_GAP_ANALYSIS: "gemini-test",
        GEMINI_MODEL_QA: "gemini-test",
        GEMINI_MODEL_FALLBACK: "gemini-test",
    },
}))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/services/ai/runtime-config", () => ({ getAiRuntimeOverrides: vi.fn(async () => ({})) }))
vi.mock("@/lib/services/ai/prompt-overrides", () => ({
    getPromptOverrides: vi.fn(async () => ({})),
    resolveOperatorGuidance: vi.fn(() => undefined),
}))
const reserveTokens = vi.fn(async (..._a: unknown[]): Promise<{ allowed: boolean; reason?: string; source?: string }> => ({ allowed: true, source: "subscription" }))
const releaseTokenReservation = vi.fn(async (..._a: unknown[]) => {})
vi.mock("@/lib/token-tracking", () => ({
    canUserUseTokens: vi.fn(),
    reserveTokens: (...a: unknown[]) => reserveTokens(...a),
    releaseTokenReservation: (...a: unknown[]) => releaseTokenReservation(...a),
}))
const extractPolicyData = vi.fn()
vi.mock("@/lib/services/ai", () => ({
    getAIService: vi.fn(() => ({ isAvailable: () => true, getServiceName: () => "mock", extractPolicyData })),
}))
const tier = vi.hoisted(() => ({ value: "free" }))
vi.mock("@/lib/subscription-entitlements", () => ({
    resolveUserEntitlements: vi.fn(async () => ({ tier: tier.value, limits: {} })),
    resolveAgentEntitlements: vi.fn(async () => ({ tier: "agent_pro", isPaid: true, limits: {} })),
}))
vi.mock("@/lib/services/gap-engine", () => ({ refreshProtectionScore: vi.fn() }))
vi.mock("@/lib/services/risk-review/service", () => ({ closeReviewsByPolicyEvidence: vi.fn() }))

import { db } from "@/lib/db"
import { PolicyAnalysisOrchestratorService } from "@/lib/services/analysis/policy-analysis-orchestrator.service"
import { BASIC_EXTRACTION_DAILY_CAP, EXTRACTION_ACTIONS, MONTHLY_EXTRACTION_CAP, estimateExtractionTokens } from "@/lib/ai-spend/caps"
import { __resetSpendBreakerCache, DEFAULT_DAILY_SPEND_CEILING, dailySpendCeiling } from "@/lib/ai-spend/spend-breaker"
import { EXTRACTION_MAX_OUTPUT_TOKENS } from "@/lib/services/ai/output-caps"
import { DEFAULT_ENTITLEMENT_LIMITS } from "@/lib/pricing/plan-defaults"

const OWNER = "owner-1"
const EXTRACTION = {
    insurerName: "ΕΘΝΙΚΗ",
    policyNumber: "MP-1001",
    lineOfBusiness: "motor",
    startDate: "2026-01-01",
    endDate: "2027-01-01",
    premiumAmount: 240,
    coverageSummary: "Αστική ευθύνη",
    evidence: { sufficient: true },
    acordData: {},
}

/** The orchestrator, with the document READ counted (prepareDocument is the only reader). */
function orchestrator() {
    const svc = new PolicyAnalysisOrchestratorService()
    const read = vi.fn(async () => ({ document: { data: "x", mimeType: "application/pdf" }, documentId: "doc-1", documentHash: "hash-1" }))
    ;(svc as any).prepareDocument = read
    return { svc, read }
}

function seedLogs(actionType: string, n: number, ageMs = 60_000) {
    for (let i = 0; i < n; i++) {
        state.logs.push({ id: `seed-${actionType}-${i}`, adminUserId: OWNER, actionType, timestamp: new Date(Date.now() - ageMs), metadata: { policyId: "other", state: "finished" } })
    }
}

beforeEach(() => {
    vi.clearAllMocks()
    __resetSpendBreakerCache()
    tier.value = "free"
    state.seq = 0
    state.logs = []
    state.spend = 0
    state.policy = {
        id: "pol-1",
        ownerUserId: OWNER,
        insurerName: "__PENDING_EXTRACTION__",
        policyNumber: "PENDING-AB12",
        lineOfBusiness: "motor",
        startDate: new Date("2026-09-03"),
        endDate: new Date("2026-09-04"),
        premiumAmount: null,
        coverageSummary: null,
        status: "analyzing",
        acordData: {},
    }
    state.docs = [
        {
            id: "doc-1",
            policyId: "pol-1",
            documentHash: "hash-1",
            extractionCache: null,
            extractedAt: null,
            processingStatus: "processing",
            validationJson: { evidence: { pageCount: 4 } },
            uploadedAt: new Date("2026-09-03"),
            supersededById: null,
            documentKind: null,
        },
    ]
    extractPolicyData.mockReset()
    extractPolicyData.mockResolvedValue(EXTRACTION)
    reserveTokens.mockResolvedValue({ allowed: true, source: "subscription" })
})

describe("the stored result is served — the document is read and bought once", () => {
    it("called twice: one provider call, and the second call never reads the document", async () => {
        const first = orchestrator()
        expect((await first.svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
        expect(first.read).toHaveBeenCalledTimes(1)

        const second = orchestrator()
        expect((await second.svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
        expect(second.read).not.toHaveBeenCalled()
        // Only the one billable call wrote a counted row.
        expect(state.logs.filter((r) => r.actionType === EXTRACTION_ACTIONS.basic)).toHaveLength(1)
    })

    it("reserves the tier's tokens before the call and releases them after", async () => {
        await orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        expect(extractPolicyData).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ singleAttempt: true }))
        expect(reserveTokens).toHaveBeenCalledTimes(1)
        const [, estimate] = reserveTokens.mock.calls[0] as [string, number]
        expect(estimate).toBeGreaterThan(0)
        expect(estimate).toBeLessThan(102_000)
        expect(releaseTokenReservation).toHaveBeenCalledWith(OWNER, estimate)
        expect(reserveTokens.mock.invocationCallOrder[0]).toBeLessThan(extractPolicyData.mock.invocationCallOrder[0]!)
    })
})

describe("one extraction per policy at a time", () => {
    it("blocks a new document after the lifetime Free extraction, even in a fresh month", async () => {
        vi.mocked(db.user.updateMany).mockResolvedValueOnce({ count: 0 })
        const result = await orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        expect(result).toMatchObject({ status: "blocked", reason: "initial_extraction_used" })
        expect(db.user.updateMany).toHaveBeenCalledWith({
            where: { id: OWNER, trialAnalysisUsedAt: null },
            data: { trialAnalysisUsedAt: expect.any(Date) },
        })
        expect(extractPolicyData).not.toHaveBeenCalled()
        expect(releaseTokenReservation).toHaveBeenCalled()
    })

    it("stops historical personal usage before reading or reserving, even without the new marker", async () => {
        vi.mocked(db.tokenUsage.findFirst).mockResolvedValueOnce({ createdAt: new Date("2025-01-01") } as any)
        const { svc, read } = orchestrator()
        expect(await svc.extractBasicSummary("pol-1", OWNER)).toMatchObject({ status: "blocked", reason: "initial_extraction_used" })
        expect(db.tokenUsage.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId: OWNER, policy: { ownerUserId: OWNER }, operationType: "policy_analysis", totalTokens: { gt: 0 } },
        }))
        expect(state.policy!.acordData.processingError).toMatchObject({ code: "INITIAL_EXTRACTION_USED", retryable: false })
        expect(read).not.toHaveBeenCalled()
        expect(reserveTokens).not.toHaveBeenCalled()
        expect(extractPolicyData).not.toHaveBeenCalled()
    })

    it("does not charge a possible paid reading against the personal Free allowance", async () => {
        vi.mocked(db.tokenUsage.findFirst).mockResolvedValueOnce({ createdAt: new Date("2025-01-01") } as any)
        vi.mocked(db.subscription.findFirst).mockResolvedValueOnce({ id: "paid" } as any)
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
        expect(extractPolicyData).toHaveBeenCalledOnce()
    })

    it("keeps the document and fails closed on a history lookup error", async () => {
        vi.mocked(db.tokenUsage.findFirst).mockRejectedValueOnce(new Error("offline"))
        expect(await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).toMatchObject({ status: "blocked", reason: "ai_capacity_paused" })
        expect(extractPolicyData).not.toHaveBeenCalled()
        expect(db.user.updateMany).not.toHaveBeenCalled()
    })

    it("does not spend a lifetime claim on Plus", async () => {
        tier.value = "plus"
        await orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        expect(db.user.updateMany).not.toHaveBeenCalled()
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
    })

    it("two concurrent calls: one provider call, the other reports in_progress and writes no counted row", async () => {
        let finish!: (v: unknown) => void
        extractPolicyData.mockImplementation(() => new Promise((resolve) => { finish = resolve }))

        const a = orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        // Let A reach the provider before B starts.
        await vi.waitFor(() => expect(extractPolicyData).toHaveBeenCalledTimes(1))
        const b = await orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        expect(b.status).toBe("in_progress")

        finish(EXTRACTION)
        expect((await a).status).toBe("completed")
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
        expect(state.logs.filter((r) => r.actionType === EXTRACTION_ACTIONS.basic)).toHaveLength(1)
    })

    it("a failed extraction releases its claim: the retry is not held for the window", async () => {
        extractPolicyData.mockRejectedValueOnce(new Error("provider 500"))
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("failed")
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
        expect(extractPolicyData).toHaveBeenCalledTimes(2)
    })
})

describe("over a cap: refused before the document is read, kept and told why", () => {
    const expectRefused = async (reason: string, code: string) => {
        const { svc, read } = orchestrator()
        const result = await svc.extractBasicSummary("pol-1", OWNER)
        expect(result).toEqual({ status: "blocked", reason })
        expect(extractPolicyData).not.toHaveBeenCalled()
        expect(read).not.toHaveBeenCalled()
        // KEEP-AND-INFORM: the row stays, stamped with the code the wallet localises.
        expect(state.policy!.status).toBe("action_needed")
        expect(state.policy!.acordData.processingError).toMatchObject({ code, retryable: true })
        expect(state.docs).toHaveLength(1)
    }

    it(`the daily cap: ${BASIC_EXTRACTION_DAILY_CAP} basic extractions in 24h`, async () => {
        seedLogs(EXTRACTION_ACTIONS.basic, BASIC_EXTRACTION_DAILY_CAP)
        await expectRefused("ai_daily_limit", "AI_DAILY_LIMIT")
    })

    it("the daily cap is rolling: yesterday's extractions do not count", async () => {
        seedLogs(EXTRACTION_ACTIONS.basic, BASIC_EXTRACTION_DAILY_CAP, 25 * 60 * 60 * 1000)
        // …but they do count toward the month, so give the month room.
        tier.value = "plus"
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
    })

    it(`the monthly extraction count (free: ${MONTHLY_EXTRACTION_CAP.free}), every path counted`, async () => {
        seedLogs(EXTRACTION_ACTIONS.bulk, MONTHLY_EXTRACTION_CAP.free)
        await expectRefused("monthly_limit_reached", "TOKEN_LIMIT_BLOCKED")
    })

    it("the tier's token budget", async () => {
        reserveTokens.mockResolvedValue({ allowed: false, reason: "monthly_limit_reached" })
        await expectRefused("monthly_limit_reached", "TOKEN_LIMIT_BLOCKED")
    })

    it("the spend breaker sheds a free account at 70% of the ceiling", async () => {
        state.spend = DEFAULT_DAILY_SPEND_CEILING * 0.7
        await expectRefused("ai_capacity_paused", "AI_UNAVAILABLE")
    })

    it("…but not a Family account, and an unreadable spend sheds nothing", async () => {
        state.spend = DEFAULT_DAILY_SPEND_CEILING * 5
        tier.value = "pro"
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")

        __resetSpendBreakerCache()
        tier.value = "free"
        state.docs[0].extractedAt = null
        state.docs[0].extractionCache = null
        state.spend = new Error("db down")
        expect((await orchestrator().svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
    })

    it("a stored result is served even over a cap: it costs nothing", async () => {
        await orchestrator().svc.extractBasicSummary("pol-1", OWNER)
        seedLogs(EXTRACTION_ACTIONS.basic, BASIC_EXTRACTION_DAILY_CAP)
        const { svc, read } = orchestrator()
        expect((await svc.extractBasicSummary("pol-1", OWNER)).status).toBe("completed")
        expect(read).not.toHaveBeenCalled()
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
    })
})

describe("the deep pipeline's extraction counts toward the same month (A6)", () => {
    const admit = (roles: string) => (orchestrator().svc as any).admitDeepExtraction(OWNER, roles, "pol-1", "run-1") as Promise<void>

    it(`Family at its monthly count (${MONTHLY_EXTRACTION_CAP.pro}): the run is BLOCKED keep-and-inform, not failed`, async () => {
        tier.value = "pro"
        seedLogs(EXTRACTION_ACTIONS.deep, MONTHLY_EXTRACTION_CAP.pro)
        await expect(admit("policyholder")).rejects.toMatchObject({ blockedReason: "monthly_limit_reached", code: "TOKEN_LIMIT_BLOCKED" })
        expect(state.logs.filter((r) => r.actionType === EXTRACTION_ACTIONS.deep)).toHaveLength(MONTHLY_EXTRACTION_CAP.pro)
    })

    it("under the count: admitted, and the row the count reads is written", async () => {
        tier.value = "pro"
        await admit("policyholder")
        expect(state.logs.filter((r) => r.actionType === EXTRACTION_ACTIONS.deep)).toHaveLength(1)
    })

    it("an agent is bounded by the published analysis count, not this one", async () => {
        seedLogs(EXTRACTION_ACTIONS.deep, 500)
        await expect(admit("agent")).resolves.toBeUndefined()
    })
})

describe("the bounds do not starve a legitimate wallet", () => {
    // Production measured 27,797 tokens per extraction on average (platform-costs §0.2).
    const MEASURED_MEAN = 27_797
    /** Extractions a month the budget admits: each reserves `estimate` on top of what was recorded. */
    const admitted = (budget: number, estimate: number) => Math.floor((budget - estimate) / MEASURED_MEAN) + 1

    it.each(["free", "plus"] as const)("%s: the token reservation admits every policy place, plus retries", (tier) => {
        const { monthlyTokenBudget, policies } = DEFAULT_ENTITLEMENT_LIMITS[tier]
        const estimate = estimateExtractionTokens(4, EXTRACTION_MAX_OUTPUT_TOKENS)
        expect(admitted(monthlyTokenBudget as number, estimate)).toBeGreaterThan(policies as number)
    })

    it("the token budget alone cannot enforce the lifetime Free cap", () => {
        const { monthlyTokenBudget, policies } = DEFAULT_ENTITLEMENT_LIMITS.free
        expect(admitted(monthlyTokenBudget as number, 102_000)).toBeGreaterThan(policies as number)
    })

    it.each(["free", "plus", "pro"] as const)("%s: the monthly count admits every policy place", (tier) => {
        expect(MONTHLY_EXTRACTION_CAP[tier]).toBeGreaterThan(DEFAULT_ENTITLEMENT_LIMITS[tier].policies as number)
    })

    it("the ceiling comes from AI_DAILY_SPEND_CEILING_EUR, with a safe default for junk", () => {
        expect(dailySpendCeiling("75")).toBe(75)
        expect(dailySpendCeiling(undefined)).toBe(DEFAULT_DAILY_SPEND_CEILING)
        expect(dailySpendCeiling("-5")).toBe(DEFAULT_DAILY_SPEND_CEILING)
        expect(dailySpendCeiling("lots")).toBe(DEFAULT_DAILY_SPEND_CEILING)
    })
})

describe("comparison-only extraction", () => {
    it("caches the selected offer without activating a new period or changing the policy", async () => {
        Object.assign(state.docs[0], { source: "agent", documentKind: "renewal_notice" })
        const before = structuredClone(state.policy)
        const { svc, read } = orchestrator()
        expect((await svc.extractBasicSummary("pol-1", OWNER, { documentId: "doc-1" })).status).toBe("completed")
        expect(db.user.updateMany).not.toHaveBeenCalled()
        expect(read).toHaveBeenCalledWith("pol-1", "doc-1")
        expect(state.docs[0].extractionCache).toBeTruthy()
        expect(state.policy).toEqual(before)
        expect((await svc.extractBasicSummary("pol-1", OWNER)).status).toBe("blocked")
        expect(extractPolicyData).toHaveBeenCalledTimes(1)
    })
    it("leaves policy and documents intact on a failed comparison", async () => {
        Object.assign(state.docs[0], { source: "agent", documentKind: "policy_schedule" })
        const before = structuredClone([state.policy, state.docs])
        extractPolicyData.mockRejectedValueOnce(new Error("provider unavailable"))
        const { svc } = orchestrator()
        expect((await svc.extractBasicSummary("pol-1", OWNER, { documentId: "doc-1" })).status).toBe("failed")
        expect([state.policy, state.docs]).toEqual(before)
    })
})
