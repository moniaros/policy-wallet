/**
 * What has actually been done to ONE policy's document, in one word.
 *
 * The home row used to have two answers: «Ανάγνωση AI …» when `lastAnalyzedAt`
 * was set, and «Η ανάλυση δεν έχει ολοκληρωθεί» otherwise. On the Free and
 * Plus plans `lastAnalyzedAt` is never written — upload runs only the basic
 * reading (`extractBasicSummary`) and the deep run is refused for the tier
 * (`canRunDeepAnalysis`) — so every policy on those plans read «not completed»
 * FOREVER, promising a completion the code will never perform. A policy whose
 * owner never gave AI consent, or whose run hit the token limit, read the same
 * sentence, although nothing will complete there either until someone acts.
 * (docs/audits/policyholder-journeys-2026-11-25.md, A4.)
 *
 * This module decides which of those situations a policy is in, from the
 * stored row and the plan, so every surface words the same situation the same
 * way:
 *
 *   `analysed`          — the deep analysis completed (`lastAnalyzedAt`).
 *   `reading`           — the document is being read now (stored `analyzing`).
 *   `blocked_consent`   — nothing will run until the owner gives AI consent.
 *   `blocked_quota`     — the run stopped at the token limit.
 *   `failed`            — the reading did not complete for another reason.
 *   `basic_not_in_plan` — the basic details were read; the gap check is not in
 *                         this plan and will not run on it.
 *   `pending`           — no document reading, or an available deep check has not run.
 *
 * A stored processing error counts only while the row is still in the state
 * that error put it in (`action_needed` / `incomplete`): a later successful
 * reading writes `active` without clearing the old error, and a stale code
 * must not keep naming a block that has been lifted.
 */

import { analysisSources, selectSourceDocument } from "./renewal-chain"
import { canRunDeepAnalysis } from "@/lib/monetization/feature-gates"
import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"
import type { PlanTier } from "@/types/subscription-entitlements"

export type PolicyAnalysisState =
    | "analysed"
    | "reading"
    | "blocked_consent"
    | "blocked_quota"
    | "initial_used"
    | "failed"
    | "basic_not_in_plan"
    | "pending"

export const POLICY_ANALYSIS_STATES: readonly PolicyAnalysisState[] = [
    "analysed",
    "reading",
    "blocked_consent",
    "blocked_quota",
    "initial_used",
    "failed",
    "basic_not_in_plan",
    "pending",
]

export interface AnalysisStatePolicy {
    status?: string | null
    lastAnalyzedAt?: Date | string | null
    acordData?: unknown
}

/** Stored ingestion states that mean "the last attempt did not finish". */
const STORED_INCOMPLETE = new Set(["action_needed", "incomplete"])

function processingErrorCodeOf(acordData: unknown): string | null {
    const code = (acordData as { processingError?: { code?: unknown } } | null | undefined)?.processingError?.code
    return typeof code === "string" && code.length > 0 ? code : null
}

/**
 * May the deep analysis run for this viewer's own uploads?
 *
 * The orchestrator admits an agent initiator whatever the B2C tier (agents are
 * metered by their own plan), and otherwise asks `canRunDeepAnalysis(tier)` —
 * the ONE predicate. Same two inputs here, so a display cannot promise or deny
 * what the server would do.
 */
export function deepAnalysisAvailableFor(input: { tier: PlanTier; roles?: string | null }): boolean {
    if (String(input.roles ?? "").includes("agent")) return true
    return canRunDeepAnalysis(input.tier)
}

/**
 * The display name of the cheapest B2C plan whose tier clears the deep-analysis
 * gate («Family» today). Derived from the predicate, so copy that says «… is
 * included in {plan}» cannot name a plan that does not unlock it.
 */
export function deepAnalysisPlanName(): string {
    const tiers: PlanTier[] = ["plus", "pro"]
    const tier = tiers.find((candidate) => canRunDeepAnalysis(candidate)) ?? "pro"
    return DEFAULT_PLAN_FACTS.find((plan) => plan.tierKey === tier)?.displayName ?? tier
}

export type ManualAnalysisAction = "readOnly" | "document" | "run" | { plan: string }

/** Manual deep analysis is separate from the initial upload allowance.
 * A paid plan cannot grant access to another person's file or supply a missing document.
 * The server action still checks permissions, budgets and consent on every request.
 */
export function manualAnalysisAction(input: {
    tier: PlanTier
    roles?: string | null
    canAnalyze: boolean
    documents: Parameters<typeof analysisSources>[0]
}): ManualAnalysisAction {
    if (!input.canAnalyze) return "readOnly"
    if (!selectSourceDocument(analysisSources(input.documents))) return "document"
    return deepAnalysisAvailableFor(input) ? "run" : { plan: deepAnalysisPlanName() }
}

export function resolvePolicyAnalysisState(
    policy: AnalysisStatePolicy,
    options: { deepAnalysisAvailable: boolean }
): PolicyAnalysisState {
    const stored = String(policy.status ?? "").toLowerCase()

    const code = processingErrorCodeOf(policy.acordData)
    if (STORED_INCOMPLETE.has(stored) && code) {
        if (code === "AI_CONSENT_REQUIRED") return "blocked_consent"
        if (code === "INITIAL_EXTRACTION_USED") return "initial_used"
        if (code === "TOKEN_LIMIT_BLOCKED") return "blocked_quota"
        // A deep analysis that completed before the latest attempt failed is
        // still a completed analysis; the failure is the policy page's to tell.
        if (!policy.lastAnalyzedAt) return "failed"
    }

    if (stored === "analyzing" || stored === "processing") return "reading"
    if (policy.lastAnalyzedAt) return "analysed"
    if (stored === "incomplete") return "failed"
    const basicRead = Boolean((policy.acordData as { extraction?: unknown } | null)?.extraction)
    return !options.deepAnalysisAvailable && basicRead ? "basic_not_in_plan" : "pending"
}

/** The dashboard and its wallet links must select the very same policies. */
export function dashboardReadingFilter(policy: AnalysisStatePolicy, deepAnalysisAvailable: boolean) {
    if (policy.lastAnalyzedAt) return null
    const state = resolvePolicyAnalysisState(policy, { deepAnalysisAvailable })
    if (state === "basic_not_in_plan") return "basic" as const
    if (state === "pending" || state === "reading") return "pending" as const
    return null
}
