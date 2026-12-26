/**
 * What each plan ENFORCES, stated as a claim a public page may make.
 *
 * `lib/pricing/public-pricing-content.ts` is hand-authored prose. Nothing tied
 * it to the entitlement source, and on 2026-10-21 twelve of its thirty-eight
 * capability statements were false against enforced code (Free and Plus marked
 * «Πλήρης ανάλυση AI», Agent Pro «200» analyses against an enforced 150, …).
 * Every capability the page states now carries a `ClaimKey`, and
 * `tests/unit/plan-gating-parity.test.ts` compares what it renders with what
 * this module derives — from `plan-defaults.ts` and `feature-gates.ts`, never
 * from a literal tier name.
 *
 * CLIENT-SAFE: imports plan-defaults and feature-gates only.
 */

import { FEATURE_GATES, canRunDeepAnalysis, tierUnlocks } from "@/lib/monetization/feature-gates"
import { DEFAULT_AGENT_ENTITLEMENT_LIMITS, DEFAULT_ENTITLEMENT_LIMITS } from "@/lib/pricing/plan-defaults"
import type { AgentTier, PlanTier, AgentEntitlementLimits, EntitlementLimits } from "@/types/subscription-entitlements"

export type B2cClaimKey =
    | "policies"
    | "basicSummary"
    | "deepAnalysis"
    | "gapDetection"
    | "duplicateDetection"
    | "exclusions"
    | "renewalDate"
    | "renewalEmail30"
    | "renewalLadder"
    | "interactiveQA"
    | "personalReview"
    | "reviewMonitoring"
    | "householdReview"
    | "reportExport"
    | "advisorCollaboration"
    | "multiInsurerInsights"
    | "riskTools"

export type AgentClaimKey =
    | "agent.clients"
    | "agent.analysesPerMonth"
    | "agent.bulkImportRows"
    | "agent.teamMembers"
    | "agent.questionnaireTemplates"
    | "agent.renewalAutomation"
    | "agent.commissionTracking"
    | "agent.crossSellIntelligence"
    | "agent.expiryList"
    | "agent.clientScreen"
    | "agent.riskTools"

export type ClaimKey = B2cClaimKey | AgentClaimKey

/**
 * `true` / `false` — a capability. `number` — a count the plan enforces.
 * `null` — unlimited. `UNSTATED` — enforced on paper but not guaranteed in
 * practice, so NO public page may state it for that plan (see agent_free
 * analyses below); a table cell renders «—», a card omits the line.
 */
export const UNSTATED = "unstated" as const
export type ClaimValue = boolean | number | null | typeof UNSTATED

export function isAgentClaim(key: ClaimKey): key is AgentClaimKey {
    return key.startsWith("agent.")
}

export function planClaim(key: ClaimKey, tier: PlanTier | AgentTier, limits?: EntitlementLimits | AgentEntitlementLimits): ClaimValue {
    if (isAgentClaim(key)) {
        const l = limits && "maxCustomers" in limits ? limits : DEFAULT_AGENT_ENTITLEMENT_LIMITS[tier as AgentTier]
        switch (key) {
            case "agent.clients":
                return l.maxCustomers
            case "agent.analysesPerMonth":
                // 5 / 50 / 150 / 400 are the published agent caps (owner decision,
                // 2026-10-22, H-027). Whether Agent Free's token budget can honour
                // its 5 is open (H-027, merge blocker) and is settled by resizing
                // the budget, not by hiding the cap.
                return l.aiAnalysesPerMonth
            case "agent.bulkImportRows":
                return l.bulkImportLimit
            case "agent.teamMembers":
                return l.teamMembers
            case "agent.questionnaireTemplates":
                return l.questionnaireTemplates
            case "agent.renewalAutomation":
                return l.renewalAutomation
            case "agent.commissionTracking":
                return l.commissionTracking
            case "agent.crossSellIntelligence":
                return l.crossSellIntelligence
            // /renewals (the list of what is expiring) and the client screen have no
            // entitlement check for any agent tier (renewals/page.tsx, getAgentRenewals).
            // The client loss test, risk plan, report and area view check the role and
            // the client relationship, never a plan (customers/[id]/risk, insights/exposure).
            case "agent.riskTools":
            case "agent.expiryList":
            case "agent.clientScreen":
                return true
        }
    }
    const l = limits && "policies" in limits ? limits : DEFAULT_ENTITLEMENT_LIMITS[tier as PlanTier]
    switch (key as B2cClaimKey) {
        case "policies":
            return l.policies
        // Upload-time extraction runs on every tier (extract/route.ts).
        case "basicSummary":
            return true
        // THE deep-analysis predicate. Never a literal tier.
        case "deepAnalysis":
            return canRunDeepAnalysis(tier as PlanTier)
        // The gap step runs INSIDE the deep pipeline (orchestrator gap_detection),
        // so it needs both the deep-analysis gate and the gap gate — reading
        // only `gapAnalysisPerDay` (which gates /api/v1/recommendations) would let
        // the two rows disagree the day full_ai_policy_analysis moves (PW-ENTITLE-01).
        case "gapDetection":
            return canRunDeepAnalysis(tier as PlanTier) && tierUnlocks(tier as PlanTier, FEATURE_GATES.advanced_gap_detection)
        // Portfolio rules, ungated (see plan-gating-parity.test.ts header).
        case "duplicateDetection":
            return true
        // The 30-day rung is sent on every tier (renewal.service.ts, milestones.ts).
        case "renewalEmail30":
            return true
        // Exclusions are stored at upload and rendered by ExclusionsCard with no gate.
        case "exclusions":
            return true
        // The end date is shown for every policy whose date was read.
        case "renewalDate":
            return true
        // The 90/60/30/15/7/3 ladder is the `notifications` entitlement.
        case "renewalLadder":
            return l.notifications
        case "interactiveQA":
            return l.interactiveQA
        case "personalReview":
            return tierUnlocks(tier as PlanTier, FEATURE_GATES.insurance_review)
        case "reviewMonitoring":
            return l.notifications && tierUnlocks(tier as PlanTier, FEATURE_GATES.insurance_review)
        case "householdReview":
            return tierUnlocks(tier as PlanTier, FEATURE_GATES.household_review)
        case "reportExport":
            return Boolean(l.savingsReportExport)
        case "advisorCollaboration":
            return l.agentCollaboration
        // /protection/loss-test, /protection/plan and its report have no plan check.
        case "riskTools":
            return true
        case "multiInsurerInsights":
            return tierUnlocks(tier as PlanTier, FEATURE_GATES.multi_insurer_insights)
    }
}
