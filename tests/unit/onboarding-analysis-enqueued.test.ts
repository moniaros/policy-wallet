import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * B13 + B11 (journeys audit 2026-11-25), the onboarding actions.
 *
 * B13 — the deep reading is ENQUEUED and polled, never executed inside the
 * server action: createRun (every gate: consent, plan, document, tokens) →
 * enqueueAnalysisRun → after() only without a queue; the poll reaps the
 * caller's own dead run instead of spinning.
 *
 * B11 — an ended session is ANSWERED with { error: "UNAUTHORIZED" }, never a
 * redirect thrown out of the action mid-upload.
 */

const getAuthenticatedUser = vi.fn()
const getAuthenticatedUserOrNull = vi.fn()
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUser: (...a: unknown[]) => getAuthenticatedUser(...a),
    getAuthenticatedUserOrNull: (...a: unknown[]) => getAuthenticatedUserOrNull(...a),
}))

const { db } = vi.hoisted(() => ({
    db: {
        policy: { findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn(async (_a?: unknown) => ({})) },
        policyAnalysisRun: { findFirst: vi.fn() },
        user: { findUnique: vi.fn(async () => ({ roles: "policyholder" })) },
        policyholderProfile: { upsert: vi.fn() },
    },
}))
vi.mock("@/lib/db", () => ({ db }))

const createRun = vi.fn()
const executeRun = vi.fn(async () => ({}))
const createAndExecuteRun = vi.fn()
const extractBasicSummary = vi.fn()
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({
    PolicyAnalysisOrchestratorService: class {
        createRun = createRun
        executeRun = executeRun
        createAndExecuteRun = createAndExecuteRun
        extractBasicSummary = extractBasicSummary
    },
}))

const enqueueAnalysisRun = vi.fn(async () => true)
vi.mock("@/lib/services/analysis/analysis-queue", () => ({
    enqueueAnalysisRun: (...a: unknown[]) => (enqueueAnalysisRun as any)(...a),
}))
const reapOwnStaleRuns = vi.fn(async () => 0)
vi.mock("@/lib/services/analysis/reap-own-stale-runs", () => ({
    reapOwnStaleRuns: (...a: unknown[]) => (reapOwnStaleRuns as any)(...a),
}))
const afterCallbacks: Array<() => Promise<void>> = []
vi.mock("next/server", () => ({ after: (cb: () => Promise<void>) => afterCallbacks.push(cb) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/services/policy.service", () => ({ PolicyService: vi.fn() }))
vi.mock("@/lib/ingestion/ingest-policy-document", () => ({ DocumentGateError: class extends Error {} }))
vi.mock("@/lib/subscription-limits", () => ({ canUserAddPolicy: vi.fn(), getUpgradeMessage: vi.fn() }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveUserEntitlements: vi.fn(async () => ({ tier: "pro" })) }))
vi.mock("@/lib/monetization/feature-gates", () => ({ canRunDeepAnalysis: vi.fn(() => true) }))
vi.mock("@/lib/gaps/gap-rows", () => ({ readLiveGapRows: vi.fn(async () => [{ severity: "high" }, { severity: "low" }]) }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/invites/redeem-invite", () => ({ applyInviteRedemption: vi.fn() }))

import {
    getOnboardingAnalysisStatus,
    triggerOnboardingAnalysis,
    uploadOnboardingPolicy,
} from "@/app/onboarding/actions"
import { onboardingOutcomeOfRun } from "@/lib/onboarding/analysis-outcome"

const USER = { id: "u1", preferredLanguage: "el", roles: "policyholder" }

beforeEach(() => {
    vi.clearAllMocks()
    afterCallbacks.length = 0
    getAuthenticatedUserOrNull.mockResolvedValue({ dbUser: USER })
    db.policy.findFirst.mockResolvedValue({ id: "p1", lastAnalyzedAt: null })
    db.policyAnalysisRun.findFirst.mockResolvedValue(null)
    createRun.mockResolvedValue({ id: "run1", status: "queued", failureCode: null })
    enqueueAnalysisRun.mockResolvedValue(true)
})

describe("B13: the onboarding reading is enqueued, not executed in the action", () => {
    it("leaves a failed free reading retryable, without changing a completed policy", async () => {
        const { canRunDeepAnalysis } = await import("@/lib/monetization/feature-gates")
        vi.mocked(canRunDeepAnalysis).mockReturnValueOnce(false)
        extractBasicSummary.mockResolvedValueOnce({ status: "failed", reason: "extraction_failed" })
        expect(await triggerOnboardingAnalysis("p1")).toEqual({ success: false, status: "failed" })
        expect(db.policy.updateMany).toHaveBeenCalledWith({
            where: { id: "p1", ownerUserId: "u1", status: "analyzing" },
            data: { status: "incomplete" },
        })
    })

    it("creates the run through the orchestrator's gates, hands it to the queue, and returns the run to poll", async () => {
        const result = await triggerOnboardingAnalysis("p1")
        expect(createRun).toHaveBeenCalledWith("p1", "u1")
        expect(enqueueAnalysisRun).toHaveBeenCalledWith("run1", "el")
        expect(createAndExecuteRun).not.toHaveBeenCalled()
        expect(executeRun).not.toHaveBeenCalled()
        expect(afterCallbacks).toHaveLength(0)
        expect(result).toEqual({ success: true, status: "running", runId: "run1" })
    })

    it("without a queue it defers execution to after() — the action returns before the run executes", async () => {
        enqueueAnalysisRun.mockResolvedValueOnce(false)
        const result = await triggerOnboardingAnalysis("p1")
        expect(result.status).toBe("running")
        expect(executeRun).not.toHaveBeenCalled()
        expect(afterCallbacks).toHaveLength(1)
        await afterCallbacks[0]()
        expect(executeRun).toHaveBeenCalledWith("run1", "el")
    })

    it("a refusal from createRun (consent) comes back as its keep-and-inform code; nothing is enqueued", async () => {
        createRun.mockResolvedValueOnce({ id: "run2", status: "blocked", failureCode: "AI_CONSENT_REQUIRED" })
        const result = await triggerOnboardingAnalysis("p1")
        expect(result).toEqual({ success: false, status: "failed", error: "AI_CONSENT_REQUIRED" })
        expect(enqueueAnalysisRun).not.toHaveBeenCalled()
        expect(afterCallbacks).toHaveLength(0)
    })

    it("a run already in flight is watched, not duplicated", async () => {
        db.policyAnalysisRun.findFirst.mockResolvedValueOnce({ id: "run0", status: "queued" })
        const result = await triggerOnboardingAnalysis("p1")
        expect(result).toEqual({ success: true, status: "running", runId: "run0" })
        expect(createRun).not.toHaveBeenCalled()
        expect(enqueueAnalysisRun).not.toHaveBeenCalled()
    })

    it("a run another executor already holds is not handed to a second one", async () => {
        createRun.mockResolvedValueOnce({ id: "run3", status: "running", failureCode: null })
        const result = await triggerOnboardingAnalysis("p1")
        expect(result).toEqual({ success: true, status: "running", runId: "run3" })
        expect(enqueueAnalysisRun).not.toHaveBeenCalled()
        expect(afterCallbacks).toHaveLength(0)
    })

    it("only a failure BEFORE hand-off reverts the policy to 'incomplete'", async () => {
        createRun.mockRejectedValueOnce(new Error("boom"))
        const failed = await triggerOnboardingAnalysis("p1")
        expect(failed.status).toBe("failed")
        expect(db.policy.update).toHaveBeenCalledWith({ where: { id: "p1" }, data: { status: "incomplete" } })
    })
})

describe("B13: the poll", () => {
    it("is owner-scoped: someone else's policy answers nothing", async () => {
        db.policy.findFirst.mockResolvedValueOnce(null)
        expect(await getOnboardingAnalysisStatus("p1", "run1")).toEqual({ success: false, status: "failed" })
        expect(db.policy.findFirst).toHaveBeenCalledWith({ where: { id: "p1", ownerUserId: "u1" }, select: { id: true } })
        expect(db.policyAnalysisRun.findFirst).not.toHaveBeenCalled()
    })

    it("keeps polling while the run is in flight", async () => {
        db.policyAnalysisRun.findFirst.mockResolvedValueOnce({ id: "run1", status: "queued", failureCode: null })
        expect(await getOnboardingAnalysisStatus("p1", "run1")).toEqual({ success: true, status: "running", runId: "run1" })
        expect(reapOwnStaleRuns).not.toHaveBeenCalled()
    })

    it("a running run whose executor died is reaped through the own-runs helper and ends the poll as failed", async () => {
        db.policyAnalysisRun.findFirst
            .mockResolvedValueOnce({ id: "run1", status: "running", failureCode: null })
            .mockResolvedValueOnce({ id: "run1", status: "failed", failureCode: "LEASE_EXPIRED" })
        reapOwnStaleRuns.mockResolvedValueOnce(1)
        const result = await getOnboardingAnalysisStatus("p1", "run1")
        expect(reapOwnStaleRuns).toHaveBeenCalledWith("u1", ["p1"])
        expect(result).toEqual({ success: false, status: "failed", error: "LEASE_EXPIRED" })
    })

    it("a completed run reports the recorded finding count, never a score", async () => {
        db.policyAnalysisRun.findFirst.mockResolvedValueOnce({ id: "run1", status: "completed_with_warnings", failureCode: null })
        expect(await getOnboardingAnalysisStatus("p1", "run1")).toEqual({ success: true, status: "completed", gapCount: 2 })
    })

    it("an empty extraction is needs_review, not completed", async () => {
        db.policyAnalysisRun.findFirst.mockResolvedValueOnce({ id: "run1", status: "failed", failureCode: "EXTRACTION_EMPTY" })
        expect(await getOnboardingAnalysisStatus("p1", "run1")).toEqual({ success: false, status: "needs_review", error: "EXTRACTION_EMPTY" })
    })

    it("never starts, retries or executes a reading", async () => {
        db.policyAnalysisRun.findFirst.mockResolvedValueOnce({ id: "run1", status: "failed", failureCode: "AI_UNAVAILABLE" })
        await getOnboardingAnalysisStatus("p1", "run1")
        expect(createRun).not.toHaveBeenCalled()
        expect(executeRun).not.toHaveBeenCalled()
        expect(enqueueAnalysisRun).not.toHaveBeenCalled()
        expect(extractBasicSummary).not.toHaveBeenCalled()
    })
})

describe("B11: an ended session is answered, not redirected", () => {
    beforeEach(() => {
        getAuthenticatedUserOrNull.mockResolvedValue(null)
    })

    it("the upload answers UNAUTHORIZED before it reads the file", async () => {
        const formData = new FormData()
        formData.append("file", new File(["%PDF"], "p.pdf", { type: "application/pdf" }))
        const get = vi.spyOn(formData, "get")
        expect(await uploadOnboardingPolicy(formData)).toEqual({ success: false, error: "UNAUTHORIZED" })
        expect(get).not.toHaveBeenCalled()
        expect(getAuthenticatedUser).not.toHaveBeenCalled()
    })

    it("the reading and its poll answer UNAUTHORIZED and touch nothing", async () => {
        expect(await triggerOnboardingAnalysis("p1")).toEqual({ success: false, status: "failed", error: "UNAUTHORIZED" })
        expect(await getOnboardingAnalysisStatus("p1", "run1")).toEqual({ success: false, status: "failed", error: "UNAUTHORIZED" })
        expect(db.policy.findFirst).not.toHaveBeenCalled()
        expect(getAuthenticatedUser).not.toHaveBeenCalled()
    })
})

describe("one mapping for a run's outcome", () => {
    it.each([
        [{ status: "queued", failureCode: null }, { success: true, status: "running" }],
        [{ status: "running", failureCode: null }, { success: true, status: "running" }],
        [{ status: "completed", failureCode: null }, { success: true, status: "completed" }],
        [{ status: "completed_with_warnings", failureCode: null }, { success: true, status: "completed" }],
        [{ status: "failed", failureCode: "EXTRACTION_EMPTY" }, { success: false, status: "needs_review", error: "EXTRACTION_EMPTY" }],
        [{ status: "failed", failureCode: "DOCUMENT_REJECTED_NOT_A_POLICY" }, { success: false, status: "needs_review", error: "DOCUMENT_REJECTED_NOT_A_POLICY" }],
        [{ status: "blocked", failureCode: "TOKEN_LIMIT_BLOCKED" }, { success: false, status: "failed", error: "TOKEN_LIMIT_BLOCKED" }],
        [{ status: "failed", failureCode: null }, { success: false, status: "failed" }],
        [{ status: "something_new", failureCode: null }, { success: false, status: "failed" }],
    ])("%o → %o", (run, expected) => {
        expect(onboardingOutcomeOfRun(run)).toEqual(expected)
    })
})
