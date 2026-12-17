/**
 * Journeys audit 2026-11-25, A4 — what a policy row, the home facts and
 * «Καλύψεις & κενά» may say about a policy nobody deep-analysed.
 *
 * On Free and Plus the upload runs only the basic reading and the deep run is
 * refused for the tier, so `lastAnalyzedAt` is never written. Every such
 * policy read «Η ανάλυση δεν έχει ολοκληρωθεί» / «δεν έχουν αναλυθεί» /
 * «Δεν έχει διαβαστεί ακόμη» FOREVER — a completion the code never performs.
 * A consent- or quota-blocked policy read the same sentence.
 */
import { describe, expect, it } from "vitest"

import {
    POLICY_ANALYSIS_STATES,
    dashboardReadingFilter,
    deepAnalysisAvailableFor,
    deepAnalysisPlanName,
    manualAnalysisAction,
    resolvePolicyAnalysisState,
} from "@/lib/wallet/analysis-state"
import { canRunDeepAnalysis } from "@/lib/monetization/feature-gates"
import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"
import { derivePortfolioCounts, portfolioFacts } from "@/lib/dashboard/portfolio-summary"
import { deriveCoverageStatus, type CoverageStatusPolicy } from "@/lib/protection/coverage-status"
import { el } from "@/lib/i18n/translations/el"
import { en } from "@/lib/i18n/translations/en"

const NOW = new Date("2026-11-25T10:00:00.000Z")
const IN_A_YEAR = new Date("2027-11-01T00:00:00.000Z")

const basicRead = { status: "active", lastAnalyzedAt: null, acordData: { extraction: { analysisRunId: null } } }
const deepRead = { status: "active", lastAnalyzedAt: new Date("2026-11-01T00:00:00.000Z"), acordData: {} }
const blocked = (code: string) => ({
    status: "action_needed",
    lastAnalyzedAt: null,
    acordData: { processingError: { code, message: "x", retryable: true, occurredAt: NOW.toISOString() } },
})

describe("resolvePolicyAnalysisState — one word per situation", () => {
    it("a basic reading on a plan without the deep check is «not in plan», never «not yet»", () => {
        expect(resolvePolicyAnalysisState(basicRead, { deepAnalysisAvailable: false })).toBe("basic_not_in_plan")
        expect(resolvePolicyAnalysisState(basicRead, { deepAnalysisAvailable: true })).toBe("pending")
    })

    it("names the block: consent, quota — and a block outranks the plan", () => {
        for (const deepAnalysisAvailable of [true, false]) {
            expect(resolvePolicyAnalysisState(blocked("AI_CONSENT_REQUIRED"), { deepAnalysisAvailable })).toBe("blocked_consent")
            expect(resolvePolicyAnalysisState(blocked("INITIAL_EXTRACTION_USED"), { deepAnalysisAvailable })).toBe("initial_used")
            expect(resolvePolicyAnalysisState(blocked("TOKEN_LIMIT_BLOCKED"), { deepAnalysisAvailable })).toBe("blocked_quota")
            expect(resolvePolicyAnalysisState(blocked("ANALYSIS_FAILED"), { deepAnalysisAvailable })).toBe("failed")
        }
    })

    it("never claims a manual entry or a failed reading has a summary", () => {
        expect(resolvePolicyAnalysisState({ status: "active", acordData: null }, { deepAnalysisAvailable: false })).toBe("pending")
        expect(resolvePolicyAnalysisState({ status: "incomplete" }, { deepAnalysisAvailable: false })).toBe("failed")
    })

    it("a stale error under a later successful reading names nothing", () => {
        const stale = { ...basicRead, acordData: { ...blocked("AI_CONSENT_REQUIRED").acordData, ...basicRead.acordData } }
        expect(resolvePolicyAnalysisState(stale, { deepAnalysisAvailable: false })).toBe("basic_not_in_plan")
    })

    it("in progress is in progress; a completed deep analysis is analysed", () => {
        expect(resolvePolicyAnalysisState({ status: "analyzing", lastAnalyzedAt: null }, { deepAnalysisAvailable: false })).toBe("reading")
        expect(resolvePolicyAnalysisState(deepRead, { deepAnalysisAvailable: false })).toBe("analysed")
    })

    it("every state has a row sentence in both bundles, with no «ακόμη» where the plan cannot run the check", () => {
        for (const state of POLICY_ANALYSIS_STATES) {
            expect(el.policyholderExperience.analysisRow[state], state).toBeTruthy()
            expect(en.policyholderExperience.analysisRow[state], state).toBeTruthy()
        }
        expect(el.policyholderExperience.analysisRow.basic_not_in_plan).not.toMatch(/ακόμη|δεν έχει ολοκληρωθεί/)
        expect(el.dashboard.home.factNotInPlanMany).not.toMatch(/ακόμη/)
        expect(el.dashboard.home.noGapsNotInPlan).not.toMatch(/ακόμη/)
        expect(el.protection.statusCaveats.not_in_plan).not.toMatch(/ακόμη/)
        expect(el.protection.gaps.notAnalysedNotInPlanHint).not.toMatch(/ακόμη|ξεκινά μόλις/)
    })

    it("B6: the analysed row no longer asks for a check nobody can complete", () => {
        expect(el.policyholderExperience.analysisRow.analysed).not.toMatch(/χρειάζονται έλεγχο/)
    })
})

describe("the plan named by the copy is the plan that unlocks the check", () => {
    it("derives from canRunDeepAnalysis, not a literal", () => {
        const name = deepAnalysisPlanName()
        const tier = DEFAULT_PLAN_FACTS.find((plan) => plan.displayName === name)?.tierKey
        expect(tier).toBeDefined()
        expect(canRunDeepAnalysis(tier as "plus" | "pro")).toBe(true)
        const cheaper = (["plus", "pro"] as const).slice(0, (["plus", "pro"] as const).indexOf(tier as "plus" | "pro"))
        for (const t of cheaper) expect(canRunDeepAnalysis(t)).toBe(false)
    })

    it("admits an agent whatever the B2C tier — the orchestrator's own rule", () => {
        expect(deepAnalysisAvailableFor({ tier: "free", roles: "policyholder" })).toBe(false)
        expect(deepAnalysisAvailableFor({ tier: "free", roles: "policyholder,agent" })).toBe(true)
        expect(deepAnalysisAvailableFor({ tier: "pro", roles: "policyholder" })).toBe(canRunDeepAnalysis("pro"))
    })
})

describe("the home facts split «never analysed» into not-in-plan and pending", () => {
    const rows = [
        { ...basicRead, policyNumber: "A-1", insurerName: "Ins", endDate: IN_A_YEAR, lineOfBusiness: "motor" },
        { ...basicRead, policyNumber: "A-2", insurerName: "Ins", endDate: IN_A_YEAR, lineOfBusiness: "home" },
        { ...blocked("AI_CONSENT_REQUIRED"), policyNumber: "A-3", insurerName: "Ins", endDate: IN_A_YEAR, lineOfBusiness: "home" },
    ]

    it("Free/Plus: two basic readings are «not in plan»; nothing is «not yet»; the block is counted as failed", () => {
        const counts = derivePortfolioCounts(rows, NOW, { deepAnalysisAvailable: false })
        expect(counts).toMatchObject({ neverAnalysed: 3, notInPlan: 2, analysisPending: 0, analysisFailed: 1 })
        const kinds = portfolioFacts(counts).map((f) => `${f.kind}:${f.count}`)
        expect(kinds).toContain("notInPlan:2")
        expect(kinds.some((k) => k.startsWith("neverAnalysed"))).toBe(false)
        expect(kinds).toContain("analysisFailed:1")
    })

    it("a plan with the check: the same rows are pending, not outside a plan", () => {
        const counts = derivePortfolioCounts(rows, NOW, { deepAnalysisAvailable: true })
        expect(counts).toMatchObject({ notInPlan: 0, analysisPending: 2 })
        expect(portfolioFacts(counts).map((f) => `${f.kind}:${f.count}`)).toContain("neverAnalysed:2")
    })
})

describe("«Καλύψεις & κενά»: a plan without the check never reads «not read yet»", () => {
    const motor: CoverageStatusPolicy = {
        id: "m1",
        lineOfBusiness: "motor",
        status: "active",
        policyNumber: "ABC-123",
        insurerName: "Interamerican",
        endDate: IN_A_YEAR,
        acordData: { coverages: [{ name: "Αστική ευθύνη" }] },
        lastAnalyzedAt: null,
    }
    const derive = (deepAnalysisAvailable?: boolean) =>
        deriveCoverageStatus({ policies: [motor], gapRows: [], runs: [], expectedLines: [], coverHeldElsewhere: [], now: NOW, deepAnalysisAvailable })
    const motorRow = (r: ReturnType<typeof derive>) => r.rows.find((row) => row.branch.id === "motor")!

    it("not in plan, still «not checked» — never an all-clear", () => {
        expect(motorRow(derive(false))).toMatchObject({ status: "not_checked", reason: "not_in_plan" })
    })

    it("unchanged where the plan includes the check, or the caller does not say", () => {
        expect(motorRow(derive(true)).reason).toBe("never_analysed")
        expect(motorRow(derive(undefined)).reason).toBe("never_analysed")
    })
})

describe("manual analysis actions", () => {
    const policy = { tier: "free" as const, canAnalyze: true, documents: [{ documentKind: "policy_schedule" }] }

    it("does not offer an upgrade to bypass a read-only grant", () => {
        expect(manualAnalysisAction({ ...policy, canAnalyze: false })).toBe("readOnly")
        expect(manualAnalysisAction({ ...policy, canAnalyze: false, tier: "pro" })).toBe("readOnly")
    })

    it("requires a live analysis source before offering a run or upgrade", () => {
        for (const tier of ["free", "plus", "pro"] as const) {
            expect(manualAnalysisAction({ ...policy, tier, documents: [] })).toBe("document")
            expect(manualAnalysisAction({ ...policy, tier, documents: [
                { documentKind: "invoice" },
                { documentKind: "forms" },
                { documentKind: "renewal_notice", source: "agent" },
                { documentKind: "policy_schedule", supersededById: "replacement" },
            ] })).toBe("document")
        }
    })

    it("preserves the booklet fallback and legacy uploads", () => {
        for (const documentKind of ["terms_and_conditions", null]) {
            expect(manualAnalysisAction({ ...policy, tier: "pro", documents: [{ documentKind }] })).toBe("run")
        }
    })

    it("keeps the initial upload separate from a manual run and respects agent billing", () => {
        for (const tier of ["free", "plus", "pro"] as const) {
            expect(manualAnalysisAction({ ...policy, tier })).toEqual(
                canRunDeepAnalysis(tier) ? "run" : { plan: deepAnalysisPlanName() }
            )
        }
        expect(manualAnalysisAction({ ...policy, roles: "agent" })).toBe("run")
    })
})

it("keeps the dashboard's two reading links disjoint and omits completed and blocked reads", () => {
    const policies = [basicRead, { status: "active" }, { status: "analyzing" }, blocked("AI_CONSENT_REQUIRED"), { ...basicRead, lastAnalyzedAt: NOW }]
    for (const available of [false, true]) {
        const labels = policies.map(p => dashboardReadingFilter(p, available))
        expect(labels).toEqual([available ? "pending" : "basic", "pending", "pending", null, null])
        const counts = derivePortfolioCounts(policies, NOW, { deepAnalysisAvailable: available })
        expect(counts.notInPlan).toBe(labels.filter(label => label === "basic").length)
        expect(counts.analysisPending).toBe(labels.filter(label => label === "pending").length)
    }
})
