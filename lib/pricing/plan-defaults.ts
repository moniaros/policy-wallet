/**
 * Plan-catalog fallback constants — the code-side source of truth the DB
 * catalog merges over.
 *
 * CLIENT-SAFE: no server imports (no db, no stripe, no next/*). These values
 * are what the product falls back to whenever a DB plan row is missing or its
 * entitlements JSON fails validation (lib/pricing/plan-catalog.ts), so a bad
 * admin edit can never brick gating. They must stay in sync with
 * prisma/plan-seed-data.ts (enforced by tests/unit/plan-catalog.test.ts).
 *
 * Live values are DB rows edited via /admin/plans; do NOT edit prices here to
 * change what users see — this file only moves when the seeded baseline moves.
 */

import type {
    AgentEntitlementLimits,
    AgentTier,
    EntitlementLimits,
    PlanTier,
} from "@/types/subscription-entitlements"

// ── Tier identity ────────────────────────────────────────────────────

export type TierKey = PlanTier | AgentTier

export const B2C_TIER_KEYS: readonly PlanTier[] = ["free", "plus", "pro"]
export const AGENT_TIER_KEYS: readonly AgentTier[] = [
    "agent_free",
    "agent_starter",
    "agent_pro",
    "agency",
]
export const TIER_KEYS: readonly TierKey[] = [...B2C_TIER_KEYS, ...AGENT_TIER_KEYS]

export function isB2cTierKey(value: string | null | undefined): value is PlanTier {
    return !!value && (B2C_TIER_KEYS as readonly string[]).includes(value)
}
export function isAgentTierKey(value: string | null | undefined): value is AgentTier {
    return !!value && (AGENT_TIER_KEYS as readonly string[]).includes(value)
}

/**
 * Agent tier ordering, for "is this plan at least X?" gating.
 *
 * Lives here rather than in lib/subscription-entitlements.ts because the
 * question is asked by CLIENT components (AgentPlanGate blurs a panel a lower
 * tier cannot see). That module opens with `import { db } from "@/lib/db"`, so
 * importing one number from it pulled the whole Prisma client into the browser
 * bundle for /dashboard/agent and /customers — visible only as a stray
 * `database: no connection string configured` warning in the user's console.
 * Re-exported from the entitlements module so server callers are unaffected.
 */
export const AGENT_TIER_HIERARCHY: Record<AgentTier, number> = {
    agent_free: 0,
    agent_starter: 1,
    agent_pro: 2,
    agency: 3,
}

export function isAgentTierSufficient(currentTier: AgentTier, requiredTier: AgentTier): boolean {
    return AGENT_TIER_HIERARCHY[currentTier] >= AGENT_TIER_HIERARCHY[requiredTier]
}

/** Canonical (seeded) plan id per tier — the row /admin/plans edits. */
export const PLAN_ID_BY_TIER_KEY: Record<TierKey, string> = {
    free: "ph-free",
    plus: "ph-plus",
    pro: "ph-pro",
    agent_free: "agent-free",
    agent_starter: "agent-starter",
    agent_pro: "agent-pro",
    agency: "agent-agency",
}

/** Sold by conversation, never through checkout — the server refuses them too (lib/billing.ts). */
export const CONTACT_ONLY_PLAN_IDS: ReadonlySet<string> = new Set([PLAN_ID_BY_TIER_KEY.agency])

// ── B2C entitlement fallbacks ────────────────────────────────────────

export const DEFAULT_ENTITLEMENT_LIMITS: Record<PlanTier, EntitlementLimits> = {
    // ── Pricing v2 (2026-08-21): B2C is CAPACITY-based, not usage-based. ──
    //
    // Capacity is enforced per account. Free also has one initial extraction
    // claimed by trialAnalysisUsedAt. A null monthly cap never resets this claim.
    //
    // `monthlyTokenBudget` is an internal abuse guard, NOT a product limit. It
    // must never be shown, named, or implied in any UI: when it trips the user
    // sees the Greek keep-and-inform message, never a token number.
    //
    free: {
        policies: 1,
        aiAnalysisPerMonth: null,
        questionsPerDay: 0,
        gapAnalysisPerDay: 0,
        monthlyTokenBudget: 150_000,
        notifications: false,
        advancedAnalytics: false,
        agentCollaboration: false,
        interactiveQA: false,
        analysisComparison: false,
        portfolioGapView: false,
        priorityQueue: false,
        savingsReportExport: false,
    },
    // "Plus" (displayed) = €39/yr (€4.99/mo). Three policies, no full analysis (that is Family).
    // (Code key stays `plus`; the display name moved from "Starter" to "Plus".)
    plus: {
        policies: 3,
        aiAnalysisPerMonth: null,
        questionsPerDay: 0,
        gapAnalysisPerDay: 0,
        monthlyTokenBudget: 600_000,
        notifications: true,
        advancedAnalytics: false,
        agentCollaboration: false,
        interactiveQA: false,
        analysisComparison: false,
        portfolioGapView: false,
        priorityQueue: false,
        savingsReportExport: false,
    },
    // "Family" (displayed) = €79/yr (€8.99/mo). Ten policies, for a household.
    // 3 and 10 are the live plan rows (read on /pricing 2026-12-23, confirmed by the owner the same
    // day); this file said 10 and 25, so a fallback would have advertised room nobody gets.
    // (Code key stays `pro`; the display name moved from "Plus" to "Family".)
    pro: {
        policies: 10,
        aiAnalysisPerMonth: null,
        questionsPerDay: null,
        gapAnalysisPerDay: null,
        // Sized when Family held 25 policies and left as it is: too generous for ten, never too small.
        // INTERIM (round 7, FINAL until BUDGET-MEASURE): (25 policies × 253,200 batch path (R_max 151,200 + the
        // ungated upload extraction 102,000; policyholder runs are not independently verified) + ~100 questions × the 15,000-token headroom the Q&A gate asks for,
        // app/(protected)/wallet/actions.ts:1778) × 1.1 = 8,613,000 → 8,700,000. Replace with a measured budget
        // (QUEUE BUDGET-MEASURE: its A_p95 must include the ungated scan/upload extraction and the verification
        // actuals); Q&A can starve analyses until QA-BUDGET-SPLIT ships.
        monthlyTokenBudget: 8_700_000,
        notifications: true,
        advancedAnalytics: true,
        agentCollaboration: true,
        interactiveQA: true,
        analysisComparison: true,
        portfolioGapView: true,
        priorityQueue: true,
        savingsReportExport: true,
    },
}

// ── Agent entitlement fallbacks ──────────────────────────────────────

export const DEFAULT_AGENT_ENTITLEMENT_LIMITS: Record<AgentTier, AgentEntitlementLimits> = {
    // AGENT BUDGETS — INTERIM (H-027, owner 2026-10-23, round 7: FINAL until BUDGET-MEASURE). The PUBLISHED analysis
    // count is the cap and the token budget is a safety rail that must never bind before it. Sized for the
    // cache-miss path with verification on: R_max (151,200: the 8-rule branch, token-budget-estimator.ts) + the
    // scan/upload extraction (102,000, recorded on the same row, not gated) + the verification extraction (102,000,
    // independent-verification.ts) = 355,200 per analysis, × the published count × 1.1:
    //   agent_free 5 → 1,953,600 → 2,000,000 · agent_starter 50 → 19,536,000 → 19,600,000
    //   agent_pro 150 → 58,608,000 → 58,700,000 · agency 400 → 156,288,000 → 156,300,000
    // tests/unit/budget-reaches-published-count.test.ts enforces it. These are ESTIMATE-based and are to be
    // replaced by MEASURED budgets before GA: ((N−1)·A_p95 + R)·1.1 (QUEUE BUDGET-MEASURE, a GA blocker).
    // (Earlier: a 500,000-token free agent drew 3.3× a free consumer; the free tier's job is to
    // demonstrate the product — its five analyses are now funded, not just promised.)
    agent_free: {
        maxCustomers: 10,
        maxPoliciesPerCustomer: 5,
        aiAnalysesPerMonth: 5,
        monthlyTokenBudget: 2_000_000,
        collaborationThreads: true,
        questionnaireTemplates: 0,
        brandedPortal: false,
        pipelineAnalytics: false,
        renewalAutomation: false,
        commissionTracking: false,
        bulkImportLimit: 10,
        apiAccess: false,
        teamMembers: 1,
        portfolioGapView: false,
        analysisComparison: false,
        savingsReportExport: false,
        brandedReport: false,
        priorityQueue: false,
        crossSellIntelligence: false,
        proposalFlow: false,
        documentRequestFlow: false,
        sharedPolicyRoom: false,
        asyncMessaging: true,
        privateNotes: false,
    },
    agent_starter: {
        maxCustomers: 100,
        maxPoliciesPerCustomer: 20,
        aiAnalysesPerMonth: 50,
        monthlyTokenBudget: 19_600_000,
        collaborationThreads: true,
        questionnaireTemplates: 5,
        brandedPortal: true,
        pipelineAnalytics: true,
        renewalAutomation: false,
        commissionTracking: false,
        bulkImportLimit: 100,
        apiAccess: false,
        teamMembers: 1,
        portfolioGapView: true,
        analysisComparison: true,
        savingsReportExport: false,
        brandedReport: false,
        priorityQueue: false,
        crossSellIntelligence: false,
        proposalFlow: true,
        documentRequestFlow: true,
        sharedPolicyRoom: true,
        asyncMessaging: true,
        privateNotes: false,
    },
    agent_pro: {
        maxCustomers: 500,
        maxPoliciesPerCustomer: null,
        aiAnalysesPerMonth: 150,
        monthlyTokenBudget: 58_700_000,
        collaborationThreads: true,
        questionnaireTemplates: null,
        brandedPortal: true,
        pipelineAnalytics: true,
        renewalAutomation: true,
        commissionTracking: true,
        bulkImportLimit: 500,
        apiAccess: false, // de-listed: sold with zero implementation. Re-enable when a real API + keys ship.
        teamMembers: 3,
        portfolioGapView: true,
        analysisComparison: true,
        savingsReportExport: true,
        brandedReport: true,
        priorityQueue: true,
        crossSellIntelligence: true,
        proposalFlow: true,
        documentRequestFlow: true,
        sharedPolicyRoom: true,
        asyncMessaging: true,
        privateNotes: true,
    },
    agency: {
        maxCustomers: null,
        maxPoliciesPerCustomer: null,
        aiAnalysesPerMonth: 400,
        monthlyTokenBudget: 156_300_000,
        collaborationThreads: true,
        questionnaireTemplates: null,
        brandedPortal: true,
        pipelineAnalytics: true,
        renewalAutomation: true,
        commissionTracking: true,
        bulkImportLimit: null,
        apiAccess: false, // de-listed: sold with zero implementation. Re-enable when a real API + keys ship.
        teamMembers: null,
        portfolioGapView: true,
        analysisComparison: true,
        savingsReportExport: true,
        brandedReport: true,
        priorityQueue: true,
        crossSellIntelligence: true,
        proposalFlow: true,
        documentRequestFlow: true,
        sharedPolicyRoom: true,
        asyncMessaging: true,
        privateNotes: true,
    },
}

// ── Price / trial / token fallbacks ──────────────────────────────────

/**
 * Advertised VAT-inclusive annual prices (EUR) per canonical plan id.
 * Fallback for Plan.annualPrice; a plan absent here falls back to 12× monthly.
 */
export const DEFAULT_ANNUAL_PRICE_BY_PLAN: Record<string, number> = {
    "ph-plus": 39, // Plus   — UI: €39/yr (monthly €4.99 × 12 = €59.88)
    "ph-pro": 79, // Family  — UI: €79/yr (monthly €8.99 × 12 = €107.88)
    // Fallback annual amounts when no explicit price is set in the agent catalog.
    "agent-starter": 290,
    "agent-pro": 790,
    "agent-agency": 1990,
}

/** Fallback for Plan.trialDays. A plan absent here has NO trial. */
export const DEFAULT_TRIAL_DAYS_BY_PLAN: Record<string, number> = {
    "ph-pro": 14,
}

/** B2C monthly token budgets — kept in lockstep with
 *  DEFAULT_ENTITLEMENT_LIMITS[tier].monthlyTokenBudget (parity-tested). */
export const DEFAULT_TOKEN_LIMITS: Record<PlanTier, number | null> = {
    free: 150_000,
    plus: 600_000,
    pro: 8_700_000,
}

// ── Canonical plan rows (synthetic catalog + seed source) ────────────

export interface DefaultPlanFacts {
    id: string
    planType: "policyholder" | "agent"
    /** Machine tier name stored in Plan.name (normalizeTier input). */
    name: string
    displayName: string
    tierKey: TierKey
    monthlyEur: number
    annualEur: number | null
    trialDays: number
    sortOrder: number
}

/**
 * The seven canonical plans. Used to build the synthetic catalog when the DB
 * is unreachable and as the single source for prisma/plan-seed-data.ts.
 */
export const DEFAULT_PLAN_FACTS: readonly DefaultPlanFacts[] = [
    { id: "ph-free", planType: "policyholder", name: "Free", displayName: "Free", tierKey: "free", monthlyEur: 0, annualEur: null, trialDays: 0, sortOrder: 0 },
    { id: "ph-plus", planType: "policyholder", name: "Plus", displayName: "Plus", tierKey: "plus", monthlyEur: 4.99, annualEur: 39, trialDays: 0, sortOrder: 1 },
    { id: "ph-pro", planType: "policyholder", name: "Pro", displayName: "Family", tierKey: "pro", monthlyEur: 8.99, annualEur: 79, trialDays: 14, sortOrder: 2 },
    { id: "agent-free", planType: "agent", name: "agent_free", displayName: "Agent Free", tierKey: "agent_free", monthlyEur: 0, annualEur: null, trialDays: 0, sortOrder: 0 },
    { id: "agent-starter", planType: "agent", name: "agent_starter", displayName: "Agent Starter", tierKey: "agent_starter", monthlyEur: 29, annualEur: 290, trialDays: 0, sortOrder: 1 },
    { id: "agent-pro", planType: "agent", name: "agent_pro", displayName: "Agent Pro", tierKey: "agent_pro", monthlyEur: 79, annualEur: 790, trialDays: 0, sortOrder: 2 },
    { id: "agent-agency", planType: "agent", name: "agency", displayName: "Agency", tierKey: "agency", monthlyEur: 199, annualEur: 1990, trialDays: 0, sortOrder: 3 },
]

/** Canonical entitlements for a tier key (either audience). */
export function defaultEntitlementsForTier(
    tierKey: TierKey
): EntitlementLimits | AgentEntitlementLimits {
    return isAgentTierKey(tierKey)
        ? DEFAULT_AGENT_ENTITLEMENT_LIMITS[tierKey]
        : DEFAULT_ENTITLEMENT_LIMITS[tierKey as PlanTier]
}
