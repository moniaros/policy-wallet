/**
 * DESIGN CONTRACT — the policyholder home («Αρχική»), story rebuild 2026-09-07.
 *
 * MODE: Operate. Direction A «Ο πίνακας» inherited; nothing new in the visual
 * world. STORY: six labelled regions in one order — my situation (#overview),
 * is there a problem (#attention, #renewals), what I do next and how I improve
 * (#plan), then the people and the record (#support, #activity). PRIMARY: one
 * per page — the next-step banner's button; every other card is a door, and no
 * two doors open the same page in different words. MATERIALS: pw-card, CardHead,
 * pw-subcard, one soft-tint accent (the banner and the current plan step), amber
 * only on a finding, no eyebrows, no score, no ring. HONESTY: counts carry their
 * denominator, severity never renders, under-review is disclosed without a
 * number, and absence of a finding is never worded as reassurance.
 */
export const runtime = 'nodejs'

import { agenda } from "@/lib/review/agenda"
import { renewalChoices } from "@/lib/decisions/choices"
import { renewalKey } from "@/lib/decisions/records"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { agendaFacts, entries, ownerPlan } from "@/lib/review/service"
import { access as reviewAccess } from "@/lib/review/rules"
import { buildHub, preventionState } from "@/lib/prevention/service"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import Link from "next/link"
import { getPolicyStatusView } from "@/lib/wallet/policy-status-view"
import { getPendingActionItems } from "../tasks/actions"
import { TodoRows } from "@/components/todo/TodoRows"
import { buildTodo, leadingTodo, type TodoKind } from "@/lib/todo/build"
import { policyTitle, policyTitleLines } from "@/lib/wallet/policy-title"
import { needsScheduleReview } from "@/lib/wallet/policy-identity"
import { redirect } from "next/navigation"
import { db } from "@/lib/db"
import { ReviewLinks } from "../review/ReviewLinks"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { upcomingTermEnds } from "@/lib/wallet/policy-facts"
import { getTranslations } from "@/lib/i18n"
import type { User } from "@prisma/client"
import { getCachedProtectionScore, getEnrichedRecommendations } from "@/lib/services/gap-engine"
import { getOpenReview } from "@/lib/services/risk-review/service"
import { getReviewPolicy } from "@/lib/services/risk-review/policy"
import { RiskReviewCard } from "@/components/risk/RiskReviewCard"
import { getTimeline } from "@/lib/services/timeline/service"
import { assembleWatch } from "@/lib/services/risk-dna/service"
import { buildProtectionPlan } from "@/lib/services/protection-plan"
import { portfolioFacts, derivePortfolioCounts } from "@/lib/dashboard/portfolio-summary"
import { gapsOnActiveCoverage } from "@/lib/gaps/gap-universe"
import { declarableLifeEvents } from "@/lib/services/life-events/registry"
import { Bell, ChevronRight, HeartPulse, Lightbulb, ListTodo, ShieldAlert, Upload } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { displayPersonName, displayPolicyNumber, firstNameLabel, policyAssetIdentifier } from "@/lib/wallet/policy-identity"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { selectPremiumBearingPolicies, calculatePremiumFootprintDetailed, premiumCurrencyOf, hasRecordedPremium } from "@/lib/wallet/premium-footprint"
import { premiumExclusionParts } from "@/lib/wallet/premium-exclusion-note"
import { deriveRenewalChecklist } from "@/lib/wallet/renewal-outlook"
import { deriveClaimDeadlines, extractPolicySections, hasAutoRenewal } from "@/lib/wallet/policy-detail"
import { complianceObligations } from "@/lib/insurance/policy-conditions"
import { getBranchIcon } from "@/lib/insurance/branch-icons"
import { latestContract } from "@/lib/billing/latest-contract"
import { PaymentFailedNotice } from "@/components/monetization/PaymentFailedNotice"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { FREE_POLICY_LIMIT } from "@/lib/monetization/feature-gates"
import { UpgradeTriggerCard } from "@/components/monetization/UpgradeTriggerCard"
import { CarriedPlanCard } from "@/components/monetization/CarriedPlanCard"
import { deriveCoverageStatus, toTileState } from "@/lib/protection/coverage-status"
import { BranchCoverageMap } from "@/components/branches/BranchCoverageMap"
import { ProtectionStatusHero } from "@/components/dashboard/home/ProtectionStatusHero"
import { AttentionList, type AttentionItem } from "@/components/dashboard/home/AttentionList"
import { reviewBeforeWarning } from "@/lib/wallet/recommendation-review"
import { reasonCountKey } from "@/lib/instrumentation/reason-count-keys"
import { ProtectionPlanCard, type ProtectionPlanStepView } from "@/components/dashboard/home/ProtectionPlanCard"
import { ProtectionMonitorCard, type MonitorSignalView } from "@/components/dashboard/home/ProtectionMonitorCard"
import { LifeEventPromptCard } from "@/components/dashboard/home/LifeEventPromptCard"
import { AdvisorSupportRow } from "@/components/dashboard/home/AdvisorSupportRow"
import { RenewalsTimelineCard } from "@/components/dashboard/home/RenewalsTimelineCard"
import { CoverageGapsWidget } from "@/components/dashboard/home/CoverageGapsWidget"
import { RecentChangesWidget } from "@/components/dashboard/home/RecentChangesWidget"
import { ProtectionPrioritiesCard } from "@/components/dashboard/home/ProtectionPrioritiesCard"
import { ProtectionProfileResumeCard } from "@/components/dashboard/home/ProtectionProfileResumeCard"
import { resolveProtectionOnboardingState, shouldEnterProtectionOnboarding } from "@/lib/services/protection-profile/state"
import { deriveProtectionPriorities } from "@/lib/services/protection-profile/derive-priorities"
import { toLifeContext } from "@/lib/services/gap-engine/life-context"
import { areaForLob, areaForRisk } from "@/lib/protection/domains"
import { loadAttentionAreas } from "@/lib/protection/load-attention-areas"
import { partitionByProvenance, provenanceOf } from "@/lib/gaps/provenance"
import { classifiedRecommendations, isReportableGap, readLiveGapRows } from "@/lib/gaps/gap-rows"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { greekVocative } from "@/lib/i18n/greek-vocative"
import { NextStepBanner, type NextStepView } from "@/components/dashboard/home/NextStepBanner"
import { fullWalletCapacity } from "@/lib/policy-quota"
import { PolicyCapacityNotice } from "@/components/wallet/PolicyCapacityNotice"
import { HomeAssetsSection } from "@/components/assets/HomeAssetsSection"
import { withAssetArrangement } from "@/lib/assets/assets-flag"
import { buildAssetRows } from "@/lib/assets/asset-rows"
import { compareAssetViews } from "@/lib/assets/asset-view"
import { QuickActions, type QuickAction } from "@/components/dashboard/home/QuickActions"
import { walletReviewCopy } from "@/lib/i18n/wallet-review"
import { CheckupNudgeCard } from "@/components/dashboard/home/CheckupNudgeCard"
import { pickCheckupUsage, resolveCheckupBenefit } from "@/lib/wellness/checkup-benefit"
import { athensDate, nudgeForDate } from "@/lib/wellness/nudges"
import { branchFamilyId } from "@/lib/insurance/taxonomy"
import { deepAnalysisAvailableFor, deepAnalysisPlanName, resolvePolicyAnalysisState } from "@/lib/wallet/analysis-state"
import { countFamilySharedPolicies } from "@/lib/wallet/family-visibility"
import { SharedWithYouCard } from "@/components/dashboard/home/SharedWithYouCard"
import { reapOwnStaleRuns } from "@/lib/services/analysis/reap-own-stale-runs"

/**
 * Money on the policyholder's own dashboard.
 *
 * This built its own Intl formatter pinned to "en-GB", so a Greek user — the
 * default — saw "€1,105" where Greek writes "1.105 €", in the same object
 * literal whose endDateLabel already switched locale correctly. Delegates to
 * the shared formatter now; the null return is kept because callers rely on
 * `|| '—'` rather than the shared formatter's "—".
 */
function formatCurrencyValue(amount: unknown, lang: 'el' | 'en', currency: string = "EUR") {
    if (amount == null) return null
    const numericAmount = typeof amount === "number" ? amount : Number(amount)
    if (!Number.isFinite(numericAmount)) return null

    return formatCurrency(numericAmount, lang, { currency, decimals: Number.isInteger(numericAmount) ? 0 : 2 })
}

/** The banner's icon per kind of to-do (components/dashboard/home/NextStepBanner.tsx). */
const NEXT_STEP_ICON: Record<TodoKind, string> = {
    ended: "renewal",
    ending: "renewal",
    document: "analysis",
    details: "upload",
    request: "agent",
    reminder: "notifications",
    plan: "monthly",
    findings: "gaps",
}

export default async function PolicyholderHomePage({ preloadedDbUser }: { preloadedDbUser?: Omit<User, "password"> } = {}) {
    const dbUser = preloadedDbUser ?? (await getAuthenticatedUser()).dbUser

    if (!preloadedDbUser) {
        // Role-guard only when accessed directly — dashboard/page.tsx already redirects
        const role = (dbUser.roles || "policyholder").split(",")[0]
        if (role !== "policyholder") {
            if (role === "agent") redirect("/dashboard/agent")
            if (role === "admin") redirect("/admin/dashboard")
        }
    }

    const lang: 'el' | 'en' = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(lang)
    const home = t.dashboard.home
    const experience = t.policyholderExperience

    // The one write this render makes, and it is a repair, not a computation:
    // a run of the person's OWN whose executor died (a platform timeout during
    // the onboarding reading, a killed function) is reaped here, exactly as
    // /wallet does, so the policy reads «δεν ολοκληρώθηκε» with a retry instead
    // of «αναλύεται» until the daily cron (journeys audit B13). Before the batch
    // so every read below sees the repaired state. One indexed query, then a
    // no-op, while nothing is analysing; it never throws.
    await reapOwnStaleRuns(dbUser.id)

    // One parallel batch for every independent read, all keyed on the same user
    // id with no ordering dependencies. Otherwise this page is READ-ONLY: never call
    // getProtectionScore / runGapEngine / refreshProtectionScore here — a GET
    // render must not compute, and freshness is the cron / upload pipeline's job.
    const reviewTime = new Date()
    const today = athensDate(reviewTime)
    const [
        policies,
        customerRelationship,
        entitlements,
        openGaps,
        cachedScore,
        openReview,
        profile,
        recentVersions,
        analysisRunGroups,
        hasNotificationPref,
        activeRecommendations,
        recStatusGroups,
        timelineEntries,
        protectionProfileRow,
        attentionBundle,
        analysisRuns,
        sharedWithYou,
        personalRecords,
        progressState,
        openRequests,
        choices,
    ] = await Promise.all([
        db.policy.findMany({
            // status ≠ deleted: a soft-deleted row (the API's DELETE path) is
            // not a policy the owner holds. Counting it inflated every number
            // on this page — the same predicate the wallet list now applies,
            // so `portfolio.policyCount` cannot disagree between the two.
            where: { ownerUserId: dbUser.id, status: { not: "deleted" } },
            include: { documents: true },
            orderBy: { endDate: "asc" },
        }),
        db.customerRelationship.findFirst({
            where: {
                policyholderUserId: dbUser.id,
                status: { notIn: ["inactive", "terminated"] },
            },
            orderBy: [{ lastInteractionAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
            // Only the two fields the greeting renders — a bare include carried the
            // adviser's whole account row (A-01b).
            include: { agent: { select: { name: true, email: true } } },
        }),
        resolveUserEntitlements(dbUser.id),
        readLiveGapRows({ scope: "disclosed",
            where: {
                policy: { ownerUserId: dbUser.id },
                status: { in: ["open", "detected", "acknowledged"] },
            },
            select: { severity: true, policyId: true, analysisRunId: true, analysisRun: { select: { finishedAt: true } }, definition: { select: { slug: true } } },
        }),
        // Protection score: READ-ONLY cached score (never runs the engine on a
        // GET render). Freshness is the cron / upload pipeline's job.
        getCachedProtectionScore(dbUser.id).catch(() => null),
        getOpenReview(dbUser.id).catch(() => null),
        db.policyholderProfile.findUnique({ where: { userId: dbUser.id } }),
        // Score history — the newest two versions carry the delta and the
        // category movement. Fails soft: the table sits behind a migration some
        // environments have not applied.
        db.riskProfileVersion
            .findMany({
                where: { userId: dbUser.id },
                orderBy: { version: "desc" },
                take: 2,
                select: {
                    version: true,
                    computedAt: true,
                    overallScore: true,
                    indeterminate: true,
                    categoryScores: true,
                    risks: true,
                },
            })
            .catch(
                () =>
                    [] as Array<{
                        version: number
                        computedAt: Date
                        overallScore: number
                        indeterminate: boolean
                        categoryScores: unknown
                        risks: unknown
                    }>
            ),
        db.policyAnalysisRun
            .groupBy({
                by: ["status"],
                where: { userId: dbUser.id },
                _count: { _all: true },
            })
            .catch(() => [] as Array<{ status: string; _count: { _all: number } }>),
        db.notificationPreference.findFirst({
            where: { userId: dbUser.id, enabled: true },
            select: { id: true },
        }),
        getEnrichedRecommendations(dbUser.id).catch(() => []),
        // R3: recommendations derived from under-review findings count nowhere.
        db.recommendationInstance
            .findMany({
                where: { userId: dbUser.id },
                select: { status: true, ruleId: true, gapInstance: { select: { definition: { select: { slug: true } } } } },
            })
            .then((rows) => {
                const counts = new Map<string, number>()
                for (const r of classifiedRecommendations(rows)) counts.set(r.status, (counts.get(r.status) ?? 0) + 1)
                return [...counts].map(([status, n]) => ({ status, _count: { _all: n } }))
            })
            .catch(() => [] as Array<{ status: string; _count: { _all: number } }>),
        getTimeline(dbUser.id, { limit: 3 }).catch(() => []),
        // Layer 1 — the statements behind «Η εικόνα σας» and the resume state.
        db.protectionProfile
            .findUnique({
                where: { userId: dbUser.id },
                select: {
                    answers: true,
                    answeredSteps: true,
                    unsureSteps: true,
                    completedAt: true,
                    skippedAt: true,
                    summaryViewedAt: true,
                    uploadChoice: true,
                    riskConcerns: true,
                    commitments: true,
                    recentChanges: true,
                    futureConsiderations: true,
                },
            })
            .catch(() => null),
        // The composed view behind «Η εικόνα σας» — needs, exposure and the
        // documents, with a confidence (lib/protection/load-attention-areas.ts).
        // Read-only; fails soft to no card rather than to a card with a claim.
        loadAttentionAreas({ userId: dbUser.id, language: lang }).catch(() => null),
        // The wallet's recent analysis runs, for the coverage status behind the
        // branch map — ONE query, reduced per policy in memory (the same
        // derivation «Καλύψεις & κενά» renders, so the two surfaces cannot
        // disagree about one branch).
        db.policyAnalysisRun
            .findMany({
                where: { userId: dbUser.id },
                orderBy: { createdAt: "desc" },
                take: 200,
                select: { id: true, policyId: true, status: true, createdAt: true, finishedAt: true, attemptedRules: true },
            })
            .catch(() => [] as Array<{ id: string; policyId: string; status: string; createdAt: Date; finishedAt: Date | null; attemptedRules: unknown }>),
        // B9: what family wallets share with this person — the SAME set /wallet
        // lists (lib/wallet/family-visibility.ts). Null when it could not be
        // read: unknown is not zero, and the onboarding decision below is not
        // made on a guess.
        countFamilySharedPolicies(dbUser.id).catch(() => null),
        entries(dbUser.id).catch(() => []),
        preventionHubEnabled() ? preventionState(dbUser.id, Number(today.slice(0, 4))).catch(() => null) : null,
        // An advisor's questionnaire or a saved reminder used to reach this person only
        // as a notification: nothing on the home said it was still open.
        getPendingActionItems().catch(() => []),
        renewalChoices(dbUser.id).catch(() => new Map<string, never>()),
    ])
    const full = await fullWalletCapacity(dbUser.id, entitlements.limits.policies, policies)
    const capacityNotice = full && <PolicyCapacityNotice capacity={full} compact className="mt-3" />
    const isFreeTier = entitlements.tier === "free"
    // Whether the deep check can run here at all (A4): the rows, the facts,
    // the tally and the map say «not in this plan» rather than «not yet».
    const deepAnalysisAvailable = deepAnalysisAvailableFor({ tier: entitlements.tier, roles: dbUser.roles })
    const deepAnalysisPlan = deepAnalysisPlanName()

    // ── Layer 1: the first stage of onboarding ───────────────────────────
    // Entered ONCE: a new customer with no policies, no completed profile and
    // no skip is sent to it. Every screen there carries a visible skip, and a
    // skip is remembered here — nobody is sent twice. "No policies" means none
    // they can SEE: a family member who holds nothing of their own but whose
    // wallet lists the family's policies is not a newcomer with nothing (B9).
    const legacyOnboardingCompleted =
        ((profile?.preferences ?? {}) as Record<string, unknown>).onboardingCompleted === true
    if (
        sharedWithYou !== null &&
        shouldEnterProtectionOnboarding({
            completedAt: protectionProfileRow?.completedAt ?? null,
            skippedAt: protectionProfileRow?.skippedAt ?? null,
            ownedPolicyCount: policies.length,
            sharedPolicyCount: sharedWithYou.total,
            legacyCompleted: legacyOnboardingCompleted,
        })
    ) {
        redirect("/onboarding")
    }
    const protectionState = resolveProtectionOnboardingState(protectionProfileRow)
    // Derived on read from the facts and the statements — never stored, never a score.
    const protectionPriorities =
        protectionProfileRow?.completedAt && profile
            ? deriveProtectionPriorities(toLifeContext(profile as any, new Date()), protectionProfileRow)
            : []

    // Plan picked at signup but never activated (carried through onboarding)
    let carriedPlan: "ph-plus" | "ph-pro" | null = null
    let carriedBilling: "monthly" | "annual" = "monthly"
    const contract = isFreeTier ? await latestContract(dbUser.id, "policyholder") : null
    if (isFreeTier && !contract) {
        const prefs = (profile?.preferences ?? {}) as Record<string, unknown>
        if (prefs.selectedPlan === "ph-plus" || prefs.selectedPlan === "ph-pro") {
            carriedPlan = prefs.selectedPlan
            carriedBilling = prefs.selectedBilling === "annual" ? "annual" : "monthly"
        }
    }

    const now = reviewTime
    // The stored status is an ingestion state nothing ever recomputes — no code
    // path writes 'expired' onto a policy — so `status === "active"` matched every
    // policy ever uploaded and inflated the premium total. Resolve the real
    // lifecycle from the extracted end date instead. Everything below (count,
    // insurers, premium, per-branch chips) derives from this one list so the
    // tiles cannot contradict each other.
    const { policies: activePolicies, unknownDurationCount } = selectPremiumBearingPolicies(policies, now)
    const insurerCount = new Set(
        activePolicies.map((policy) => policy.insurerName).filter(Boolean)
    ).size
    // Deduplicate by issuer and number BEFORE applying the horizon.
    // A superseded term must not reappear because its successor ends later.
    const upcomingRenewals = upcomingTermEnds(activePolicies, now)

    const recentDocuments = policies
        .flatMap((policy) =>
            policy.documents.map((document) => ({
                id: document.id,
                policyId: policy.id,
                fileName: document.fileName,
                uploadedAt: document.uploadedAt,
                insurerName: policy.insurerName,
            }))
        )
        .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
        .slice(0, 3)

    // Portfolio summary: total premium + LOB breakdown.
    //
    // The total is the audited footprint, not a raw sum. This card used to
    // `reduce` premiumAmount over every in-force policy and format the result as
    // euros — so a policy written in sterling was added to the euro figures and
    // the sum labelled «€», and a policy with no extracted premium silently
    // counted as 0, both with nothing on screen saying so. `calculatePremium-
    // FootprintDetailed` exists precisely to prevent that (it is what the wallet
    // uses); the dashboard headline had drifted onto its own arithmetic.
    const premiumFootprint = calculatePremiumFootprintDetailed(policies, now)
    const totalAnnualPremium = premiumFootprint.total
    const premiumCurrency = premiumFootprint.currency
    // Chips must sum to the headline, so the per-branch breakdown counts the same
    // policies the total does — the majority currency only.
    const lobBreakdown = activePolicies
        .filter((p) => hasRecordedPremium(p) && premiumCurrencyOf(p) === premiumCurrency)
        .reduce((acc, p) => {
            const lob = p.lineOfBusiness || 'other'
            if (!acc[lob]) acc[lob] = 0
            acc[lob] += Number(p.premiumAmount)
            return acc
        }, {} as Record<string, number>)

    // THE GAP UNIVERSE IS ACTIVE COVERAGE — the same predicate
    // /coverage-insights applies ("a lapsed policy is not protection; its
    // findings stay on that policy's own page"). This tally links straight to
    // that page, and used to count every gap the owner had ever accumulated —
    // 43 here against 33 there, for one portfolio (§2.8). One shared filter
    // now, so the two surfaces cannot drift.
    const liveGaps = gapsOnActiveCoverage(openGaps, policies, now)
    const openGapCount = liveGaps.length

    // Open gaps per policy, for the renewal rows' honest "points to check".
    // Profile-level gaps carry no policyId and deliberately attach to nothing.
    const gapsByPolicy = new Map<string, number>()
    for (const gap of liveGaps) {
        if (!gap.policyId) continue
        gapsByPolicy.set(gap.policyId, (gapsByPolicy.get(gap.policyId) ?? 0) + 1)
    }

    // Analysis runs, grouped once: completed => the engine has read something.
    const runCount = (statuses: string[]) =>
        analysisRunGroups
            .filter((group) => statuses.includes(group.status))
            .reduce((sum, group) => sum + group._count._all, 0)
    const hasCompletedAnalysis = runCount(["completed", "completed_with_warnings"]) > 0

    /**
     * THE FACTS, which replaced the protection score outright.
     *
     * The score was a weighted average of coverage BREADTH presented as a
     * protection verdict — `healthScore >= 70 ? «Καλή κάλυψη» : …` — rendered
     * over portfolios the measure could not describe: one never-analysed policy
     * scored «Καλή κάλυψη», a wallet where every policy had expired scored
     * «Χρειάζεται βελτίωση», and its fallback returned 100 for a portfolio
     * nothing had ever read. Removed from the product Aug 2026 (run
     * PW-MOBILE-TRANSFORM-01, halt H-001); see
     * docs/evidence/dashboard-mobile/BASELINE.md D1 and
     * tests/unit/score-containment.test.ts.
     */
    const hasPolicies = policies.length > 0
    // One importable derivation (derivePortfolioCounts) instead of five inline
    // filters, so the count-consistency guard can assert the hero, the wallet
    // tiles and the risk watch count the same portfolio.
    const portfolioInput = derivePortfolioCounts(policies, now, { deepAnalysisAvailable })
    const factLabel: Record<string, [string, string]> = {
        total: [home.factTotalOne, home.factTotalMany],
        expired: [home.factExpiredOne, home.factExpiredMany],
        expiringSoon: [home.factExpiringOne, home.factExpiringMany],
        neverAnalysed: [home.factNeverAnalysedOne, home.factNeverAnalysedMany],
        notInPlan: [home.factNotInPlanOne, home.factNotInPlanMany],
        analysisFailed: [home.factFailedOne, home.factFailedMany],
        // B1.5: policies whose branch has no authored check — never counted as assessed.
        unassessed: [home.factUnassessedOne, home.factUnassessedMany],
    }
    // Each fact keeps its KIND and its COUNT, so the hero can mark the element
    // that renders it with the kind's registered count key (the hero's
    // KIND_COUNT_KEY map — portfolio.policyCount etc.). The line used to be
    // joined into one string here, which meant the page stated «12
    // ασφαλιστήρια» with nothing machine-readable saying what the 12 counted —
    // and the count-consistency metric had to guess by matching nouns, which
    // grouped the score, an upsell's plan limit («έως 10 ασφαλιστήρια») and a
    // labelled subset together as a contradiction.
    const facts = portfolioFacts(portfolioInput).map(({ kind, count }) => {
        const [one, many] = factLabel[kind]
        // The unassessed fact carries its reason as the cell's note (visible from lg,
        // read by screen readers everywhere), not inside the count's own words.
        const note = kind === 'unassessed' ? home.factUnassessedWhy : undefined
        // A4: the not-in-plan fact names, the same way, where the check lives.
        const planNote = kind === 'notInPlan' ? home.factNotInPlanWhy.replace('{plan}', deepAnalysisPlan) : undefined
        return { kind, count, label: count === 1 ? one : many.replace('{count}', String(count)), note: note ?? planNote }
    })

    // The monitor still needs the newest assessment version (for its risks
    // snapshot) — the score value it carries is never rendered.
    const [newestVersion] = recentVersions

    const areasLine = hasPolicies
        ? activeRecommendations.length === 0
            ? null
            : activeRecommendations.length === 1
                ? home.heroAreasOne
                : home.heroAreasMany.replace('{count}', String(activeRecommendations.length))
        : null

    // What needs my attention: the top findings as risk → why → next step.
    const timingLabels: Record<string, string> = {
        now: home.attentionTimingNow,
        weeks: home.attentionTimingWeeks,
        months: home.attentionTimingMonths,
    }
    const urgencyLabels = {
        critical: home.recPriorityCritical,
        high: home.recPriorityHigh,
        medium: home.recPriorityMedium,
        low: home.recPriorityLow,
    } as const
    const attentionItems: AttentionItem[] = activeRecommendations.slice(0, 3).map((rec) => {
        const { motor, checkFirst } = reviewBeforeWarning(rec, !hasPolicies)
        return {
            id: rec.id,
            // Analytics identity (§J): the rule that decided it, else the catalogue
            // risk the engine assessed; the area from the same vocabulary the
            // priorities card speaks (lib/protection/domains.ts).
            ruleId: rec.ruleId ?? rec.riskId ?? "unknown",
            area: (rec.riskId ? areaForRisk(rec.riskId) : undefined)?.id ?? areaForLob(normalizeBranch(rec.lineOfBusiness).id)?.id,
            title: motor && checkFirst
                ? t.recommendationsPage.checkMotor : rec.title[lang] || rec.title.en,
            reason: rec.personalReason ? rec.personalReason[lang] || rec.personalReason.en : null,
            // The reason is pre-composed prose; when the risk that wrote it leads
            // with a registered quantity («2 άτομα εξαρτώνται…» ← dependants), the
            // shared map names the key so the count metric can compare it.
            reasonCountKey: reasonCountKey(rec),
            // F5: the requirement's law and article travel with the recommendation.
            citation: rec.citation ? rec.citation[lang] || rec.citation.en : null,
            urgency: rec.urgency,
            urgencyLabel: urgencyLabels[rec.urgency],
            timingLabel: !checkFirst && rec.timing && rec.timing.level !== "no_deadline" ? timingLabels[rec.timing.level] ?? null : null,
        }
    })

    // Your protection plan: recorded facts only, derived by one pure function.
    const handledRecommendationCount = recStatusGroups
        .filter((group) => group.status === "actioned" || group.status === "dismissed")
        .reduce((sum, group) => sum + group._count._all, 0)
    const plan = buildProtectionPlan({
        profileCompleted: Boolean(protectionProfileRow?.completedAt),
        policyCount: policies.length,
        hasCompletedAnalysis,
        openGapCount,
        hasAgent: Boolean(customerRelationship),
        notificationsEnabled: Boolean(hasNotificationPref),
        activeRecommendationIds: activeRecommendations.map((rec) => rec.id),
        handledRecommendationCount,
    })
    const setupStepCopy: Record<string, { title: string; description: string }> = {
        profile: { title: home.planStepProfileTitle, description: home.planStepProfileBody },
        upload: { title: home.planStepUploadTitle, description: home.planStepUploadBody },
        analysis: { title: home.planStepAnalysisTitle, description: home.planStepAnalysisBody },
        gaps: { title: home.planStepGapsTitle, description: home.planStepGapsBody },
        agent: { title: home.planStepAgentTitle, description: home.planStepAgentBody },
        notifications: { title: home.planStepNotificationsTitle, description: home.planStepNotificationsBody },
    }
    /**
     * THE PLAN IS SETUP ONLY. Coverage findings are not plan steps.
     *
     * `buildProtectionPlan` returns two kinds in one list — `setup` (upload a
     * policy, run an analysis, connect an advisor: finite, five of them, and
     * genuinely completable) and `recommendation` (coverage findings: unbounded,
     * and "completing" one means buying or changing cover, which is a different
     * act entirely). They shared one list and one progress bar, so «11 από 22»
     * told the customer they were half-way through something that has no end,
     * and the denominator moved whenever the engine found another finding.
     *
     * The findings are not lost: they are what «Χρειάζεται την προσοχή σας»
     * renders, from the same recommendation rows, one section up. Showing them
     * again here as plan steps was the third of the page's three gap surfaces.
     */
    const setupSteps = plan.steps.filter((step) => step.kind === "setup")
    const setupCompleted = setupSteps.filter((step) => step.state === "done").length
    const planStepViews: ProtectionPlanStepView[] = []
    for (const step of setupSteps) {
        if (step.kind === "setup") {
            const copy = setupStepCopy[step.id]
            planStepViews.push({
                id: step.id,
                kind: step.kind,
                state: step.state,
                href: step.href,
                title: copy?.title ?? step.id,
                description: step.state === "open" ? copy?.description ?? null : null,
            })
            continue
        }
    }
    // Open findings live in the attention section; the plan links there rather
    // than restating them.
    const openFindingCount = plan.steps.filter(
        (step) => step.kind === "recommendation" && step.state === "open"
    ).length
    const planMoreOpenLabel =
        openFindingCount > 0 ? home.planMoreOpen.replace('{count}', String(openFindingCount)) : null

    // The standing watch — computed only for entitled accounts (the capability
    // is what the non-entitled card sells; rendering fabricated signals under a
    // blur would be a lie about work never done). Assembly is pure CPU over the
    // rows already fetched above.
    const monitorEntitled = entitlements.limits.advancedAnalytics === true
    let monitorSignals: MonitorSignalView[] | null = null
    if (monitorEntitled && (hasPolicies || recentVersions.length > 0)) {
        try {
            const verdictLabels = {
                clear: home.monitorVerdictClear,
                attention: home.monitorVerdictAttention,
                action: home.monitorVerdictAction,
            } as const
            monitorSignals = assembleWatch({
                profile,
                policies,
                latestVersion: newestVersion
                    ? { computedAt: newestVersion.computedAt, risks: newestVersion.risks }
                    : null,
                // The last engine RUN, not the last material change — versions
                // only move when something moved.
                lastAssessedAt: cachedScore?.computedAt ?? null,
                now,
            }).map((signal) => ({
                id: signal.id,
                label: signal.label[lang],
                verdict: signal.verdict,
                verdictLabel: verdictLabels[signal.verdict],
                detail: signal.detail ? signal.detail[lang] : null,
                // Segmented detail, localized: each counted quantity keeps its
                // data-count key through to the DOM (§6.7).
                detailParts: signal.detailParts
                    ? signal.detailParts.map((part) => ({
                          text: part.text[lang] || part.text.en,
                          countKey: part.countKey,
                          factKey: part.factKey,
                      }))
                    : null,
                action: signal.action ? signal.action[lang] : null,
            }))
        } catch (error) {
            // Never render a broken watch — the section is omitted instead.
            console.error("Failed to assemble protection watch:", error)
            monitorSignals = null
        }
    }
    /**
     * AT MOST ONE UPGRADE OFFER ON THE PAGE.
     *
     * Three rendered independently — the policy-cap meter, the monitoring
     * placeholder, and the multi-insurer teaser — and each styled its button as
     * the page's primary action, so 3 of the 4 primaries measured at Goal 2 were
     * upgrade buttons. The monitoring one is a SUBSTITUTION (it occupies the
     * monitor slot and explains what monitoring is), so it does not add a card;
     * the other two do. When the substitution is showing, the standalone offers
     * stand down.
     */
    const monitorPlaceholderShown = !monitorEntitled
    const standaloneUpgrade: "policy_upload_limit" | "multi_insurer_insights" | null =
        !isFreeTier || monitorPlaceholderShown
            ? null
            : policies.length >= 2
                ? "policy_upload_limit"
                : insurerCount >= 2
                    ? "multi_insurer_insights"
                    : null

    const monitorLastCheckedLabel = cachedScore
        ? home.monitorLastChecked.replace('{date}', formatDate(cachedScore.computedAt, lang))
        : null

    const lifeEventChips = declarableLifeEvents()
        .slice(0, 4)
        .map((event) => ({ id: event.id, label: event.label[lang] }))

    // Everything the total leaves out, said plainly — matching the wallet's
    // StatusSummary. A figure that silently drops a foreign-currency or
    // premium-less policy understates what the household spends.
    const premiumExcludedParts = premiumExclusionParts(
        {
            otherCurrencyCount: premiumFootprint.otherCurrencyCount,
            unknownPremiumCount: premiumFootprint.unknownPremiumCount,
            unknownDurationCount,
        },
        t.status
    )

    const portfolioChips = Object.entries(lobBreakdown)
        .filter(([, amount]) => amount > 0)
        .sort(([, a], [, b]) => b - a)
        .map(([lob, amount]) => {
            const branch = normalizeBranch(lob)
            return {
                id: lob,
                icon: getBranchIcon(branch.id),
                // The branch NAME, not just its icon. An icon is a decoration
                // with no accessible name; two euro figures sitting under a
                // larger one with only a pictogram to tell them apart is a
                // breakdown the reader has to guess at.
                branchLabel: branch.label[lang] || branch.label.en,
                amountLabel: formatCurrencyValue(amount, lang, premiumCurrency) || '—',
            }
        })

    const decisionLabel = (policyId: string, end: Date) => {
        const choice = choices.get(renewalKey(policyId, athensDate(end)))
        return choice ? decisionCopy[lang].renewal.choices[choice].name : null
    }
    const renewalItems = upcomingRenewals.map(({ policy, endDate, days }) => {
        const branch = normalizeBranch(policy.lineOfBusiness)
        // The term bar: both ends are dates the document states. A start on
        // or after the end is a placeholder, not a term — no bar then, rather
        // than a full one claiming a year that was never read.
        const termStart =
            policy.startDate instanceof Date && policy.startDate.getTime() < endDate.getTime()
                ? policy.startDate
                : null
        const termProgressPct = termStart
            ? Math.max(
                  0,
                  Math.min(
                      100,
                      Math.round(
                          ((now.getTime() - termStart.getTime()) / (endDate.getTime() - termStart.getTime())) * 100
                      )
                  )
              )
            : null
        // The SAME derivation the policy page's renewal outlook renders — one
        // module, one count, two surfaces that cannot disagree.
        const sections = extractPolicySections(policy.acordData)
        const checkpointCount = deriveRenewalChecklist({
            openGapCount: gapsByPolicy.get(policy.id) ?? 0,
            deadlineConditionCount: deriveClaimDeadlines(sections.notableConditions).length,
            obligationCount: complianceObligations((policy.acordData as any)?.conditions).filter(
                (o) => o.severity === "critical" || o.severity === "high"
            ).length,
            hasAutoRenewal: hasAutoRenewal(sections.notableConditions),
            lastAnalyzedAt: policy.lastAnalyzedAt ?? null,
            documentCount: policy.documents.length,
        }).length
        return {
            id: policy.id,
            insurerName: policy.insurerName,
            // D11: two motor policies with the same insurer and the same number
            // of days left rendered as two identical rows. The branch, the
            // countdown and the insurer are not enough to tell one contract from
            // another — the policy number is. Through policyLabel, so a
            // placeholder sentinel never reaches the row.
            policyRef: displayPolicyNumber(policy.policyNumber),
            // P5-wallet-01: the asset identifier (plate / address / pet's name)
            // through the ONE module that owns the line→field rule. When
            // present the card renders it INSTEAD of the policy number — the
            // owner knows «ΙΖΤ-1234», not «SYMB-2025-MOT-…». Null (health,
            // life, …) leaves the row exactly as before.
            assetLabel: policyAssetIdentifier(policy),
            // Set below, once every row's identifier is known: two rows that
            // share a plate get their policy numbers back.
            showPolicyRef: false,
            termProgressPct,
            termStartLabel: termStart
                ? home.renewalTermStart.replace('{start}', formatDate(termStart, lang))
                : null,
            termAria: termStart
                ? home.renewalTermAria
                      .replace('{start}', formatDate(termStart, lang))
                      .replace('{end}', formatDate(endDate, lang))
                : null,
            icon: getBranchIcon(branch.id),
            titleLabel:
                days === 0
                    ? home.renewalToday.replace('{type}', branch.label[lang])
                    : days === 1
                        ? home.renewalInOneDay.replace('{type}', branch.label[lang])
                        : home.renewalInDays
                              .replace('{type}', branch.label[lang])
                              .replace('{days}', String(days)),
            // Athens-pinned: a bare toLocaleDateString resolves against the
            // RUNTIME zone, which is UTC on Vercel, so this rendered the
            // previous day for anything ending near Athens midnight.
            endDateLabel: formatDate(endDate, lang),
            endDay: athensDate(endDate),
            days,
            decisionLabel: decisionLabel(policy.id, endDate),
            premiumLabel: hasRecordedPremium(policy) ? formatCurrencyValue(policy.premiumAmount, lang, premiumCurrencyOf(policy)) : null,
            checkpointCount,
            checkpointLabel:
                checkpointCount === 0
                    ? null
                    : checkpointCount === 1
                        ? home.renewalCheckpointsOne
                        : home.renewalCheckpointsMany.replace('{count}', String(checkpointCount)),
        }
    })

    // D11, second sighting: the asset identifier REPLACED the policy number on
    // the row (P5-wallet-01), so two contracts on one plate rendered as one
    // row twice. When identifiers collide, the number comes back beside them.
    const assetLabelCounts = new Map<string, number>()
    for (const item of renewalItems) {
        if (item.assetLabel) assetLabelCounts.set(item.assetLabel, (assetLabelCounts.get(item.assetLabel) ?? 0) + 1)
    }
    for (const item of renewalItems) {
        item.showPolicyRef = Boolean(item.assetLabel) && (assetLabelCounts.get(item.assetLabel!) ?? 0) > 1
    }

    // The advisor's stored name can be synthetic — fall back to the account
    // email, which identifies the real counterparty, never to a fixture token.
    const agentName = customerRelationship
        ? displayPersonName(customerRelationship.agent.name) ||
          customerRelationship.agent.email ||
          ""
        : ""
    // The query above keeps every relationship that has not ENDED, which
    // includes one the advisor created and the person never accepted
    // (`pending_activation`, the column default). That one is a request, not a
    // connection (journeys audit A12).
    const advisorPending = Boolean(customerRelationship) && customerRelationship!.status !== "active"

    // Branch coverage map: tile states from policies + the cached score's
    // expected lines (already fetched above — no extra engine work)
    const policyTypeLabels = t.policyTypes as Record<string, string>
    const stateLabels = {
        covered: t.branches.statusCovered,
        attention: t.branches.statusAttention,
        not_held: t.branches.statusNotHeld,
        neutral: t.branches.statusNeutral,
        unread: t.branches.statusUnread,
    } as const
    // LIFECYCLE status in, never the stored string — buildBranchOverview's own
    // contract ("callers pass effectivePolicyStatus"), which /branches honours
    // and this page did not: an expired policy fed the map as stored-'active'
    // and painted its branch green while the /branches tile showed amber.
    // And `unread` in: a placeholder identity or an empty extraction is a
    // document on file, not cover — «Άλλο: Καλυμμένο» over a one-line PDF.
    // Since the «Καλύψεις & κενά» rebuild (2026-09-07) the map reads the SAME
    // coverage status that page renders, projected onto the tile words through
    // toTileState(): an active policy nobody has analysed is «Δεν έχει
    // αξιολογηθεί» here too, never «Καλυμμένο» — one derivation, two surfaces.
    const coverageStatus = deriveCoverageStatus({
        policies: policies.map((policy) => ({
            id: policy.id,
            lineOfBusiness: policy.lineOfBusiness,
            status: policy.status,
            policyNumber: policy.policyNumber,
            insurerName: policy.insurerName,
            endDate: policy.endDate,
            acordData: policy.acordData,
            lastAnalyzedAt: policy.lastAnalyzedAt,
        })),
        gapRows: openGaps
            .filter((gap) => Boolean(gap.policyId))
            .map((gap) => ({
                policyId: gap.policyId as string,
                slug: gap.definition.slug,
                analysisRunId: gap.analysisRunId,
                runFinishedAt: gap.analysisRun?.finishedAt ?? null,
            })),
        runs: analysisRuns,
        expectedLines: cachedScore ? ((cachedScore.expectedLines as string[] | null) ?? []) : null,
        coverHeldElsewhere: Array.isArray(profile?.coverHeldElsewhere)
            ? (profile.coverHeldElsewhere as unknown[]).filter((x): x is string => typeof x === "string")
            : [],
        deepAnalysisAvailable,
        now,
    })
    const coverageMapEntries = coverageStatus.rows.map((row) => {
        const state = toTileState(row)
        return {
            id: row.branch.id,
            icon: getBranchIcon(row.branch.id),
            label: policyTypeLabels[row.branch.id] || row.branch.label[lang],
            state,
            stateLabel: stateLabels[state],
        }
    })

    // PROVENANCE classes of the same live-gap universe (B3). Severity is not an
    // axis anywhere (B1). Findings still under review are never counted in a
    // summary — the tile discloses that they exist, without a number.
    const slugOfGap = (gap: { definition?: { slug?: string | null } | null }) => gap.definition?.slug ?? null
    const gapGroups = partitionByProvenance(liveGaps, slugOfGap)
    const gapProvenanceCounts = {
        legislative: gapGroups.emphasised.filter((gap) => provenanceOf(slugOfGap(gap)) === "legislative").length,
        contractual: gapGroups.emphasised.filter((gap) => provenanceOf(slugOfGap(gap)) === "contractual").length,
        market: gapGroups.market.length,
        underReview: gapGroups.underReview.length,
    }

    // The last few things that changed, and whether we recorded why. The
    // dashboard could show a score and a list of recommendations with no
    // account of how either got there; this is the way in to that account.
    const recentChanges = timelineEntries.map((entry) => ({
        id: entry.id,
        title: entry.title[lang] || entry.title.en,
        at: entry.at.toISOString(),
        delta: entry.delta ?? null,
        explained: entry.cause !== null,
    }))

    // Layer 1 on the home: the customer's own picture of what matters, or the
    // way into saying it. Never a score — the hero stays the only verdict
    // surface — and the upload ACTION stays the hero's; this card only links.
    const protectionCard =
        protectionState.status === "completed" ? (
            attentionBundle ? (
                <ProtectionPrioritiesCard
                    areas={attentionBundle.areas}
                    priorities={protectionPriorities}
                    unsureCount={protectionState.unsureSteps.length}
                    // Policies READ (the bundle drops unread documents) — the
                    // hero's universe is every stored row and stays the hero's.
                    policyCount={attentionBundle.policyCount}
                    language={lang}
                    mapLabels={t.onboarding.protectionProfile.summary}
                    labels={{
                        kicker: home.prioritiesKicker,
                        lead: home.prioritiesLead,
                        countLabel: home.prioritiesCountLabel,
                        unsureLabel: home.prioritiesUnsureLabel,
                        areaCountLabel: home.prioritiesAreaCountLabel,
                        unknownCountLabel: home.prioritiesUnknownCountLabel,
                        coveredCountLabel: home.prioritiesCoveredCountLabel,
                        limitsUnread: home.prioritiesLimitsUnread,
                        expiringSoon: home.prioritiesExpiringSoon,
                        lapsedOnly: home.prioritiesLapsedOnly,
                        noPolicies: home.prioritiesNoPolicies,
                        uploadCta: home.prioritiesUploadCta,
                        withPolicies: home.prioritiesWithPolicies,
                        absenceCaveat: home.prioritiesAbsenceCaveat,
                        alignmentCta: home.prioritiesAlignmentCta,
                        disclaimer: home.prioritiesDisclaimer,
                    }}
                />
            ) : null
        ) : (
            <ProtectionProfileResumeCard
                variant={protectionState.status === "in_progress" ? "in_progress" : "start"}
                labels={
                    protectionState.status === "in_progress"
                        ? { kicker: home.resumeInProgressKicker, body: home.resumeInProgressBody, cta: home.resumeInProgressCta }
                        : { kicker: home.resumeStartKicker, body: home.resumeStartBody, cta: home.resumeStartCta }
                }
            />
        )

    const planCard = (
        <ProtectionPlanCard
            steps={planStepViews}
            completed={setupCompleted}
            total={setupSteps.length}
            allDone={setupCompleted === setupSteps.length}
            moreOpenLabel={planMoreOpenLabel}
            moreOpenCount={openFindingCount}
            labels={{
                kicker: home.planKicker,
                // The TEMPLATE, not the joined string: the card interpolates it
                // so each number can carry its own data-count (plan.stepsDone /
                // plan.stepsTotal). A pre-joined «3 από 5» is a quantity the
                // count-consistency scan cannot attribute.
                progressTemplate: home.planProgress,
                upToDate: home.planUpToDate,
                currentStep: home.planCurrentStep,
            }}
        />
    )

    // The audited footprint as the overview row's last cell — the ONE render
    // of portfolio.totalAnnualPremium on the page (it left the portfolio card).
    const premiumKpi =
        totalAnnualPremium > 0
            ? {
                  value: formatCurrencyValue(totalAnnualPremium, lang, premiumCurrency) || '—',
                  label: t.status.totalPremium,
                  excludedParts: premiumExcludedParts,
              }
            : null

    // ── THE STORY'S DECISIONS ─────────────────────────────────────────────
    // Situation → problem → next step → improvement. Each is decided ONCE here,
    // so the page renders one answer per question instead of six cards each
    // implying their own.

    // Greeting: first name only, in the vocative when Greek («Γιάννη», never
    // «Γιάννης»). No usable name → no greeting; the subtitle stands alone.
    const firstName = firstNameLabel(dbUser.name, dbUser.email) || null
    const pageLead = firstName
        ? `${home.greeting.replace('{name}', lang === 'el' ? greekVocative(firstName) : firstName)} ${home.subtitle}`
        : home.subtitle

    // What is waiting comes first (lib/todo/build.ts). With nothing waiting, lead
    // with a documented benefit or the current wallet review.
    const endedIds = new Set(policies.filter(p => ["expired", "cancelled"].includes(resolvePolicyLifecycle(p, now).status)).map(p => p.id))
    const hub = progressState && buildHub(policies.filter(p => p.status !== "analyzing").map(p => ({
        ...p, documents: p.documents.filter(d => !d.supersededById),
    })), progressState, now, lang)
    const { plan: preventionTasks } = ownerPlan(hub, today)
    const currentBenefit = preventionTasks.find(b => b.item.kind === "benefit" && !b.item.legacyCheckup)?.item
    const names = policyTitleLines(policies, lang)
    const active = activePolicies.filter(p => p.status !== "analyzing").map(p => ({ id: p.id, ...agendaFacts(p, now, names.get(p.id) ?? "", !!hub) }))
    const review = { today, records: personalRecords, permission: reviewAccess(entitlements), plan: preventionTasks, choices, active }
    const { next, describe } = agenda(review, lang)
    const previewPolicies = [...policies].sort((a, b) => Number(endedIds.has(a.id)) - Number(endedIds.has(b.id)))
    // PW-ASSET-01 Stage 1 — "am I covered right now?", per thing. Composed by
    // the SAME function the wallet calls (lib/assets/asset-rows.ts), from the
    // same policies and the same `now` as everything else on this page, so an
    // asset row cannot contradict a policy row here or its own row in the
    // wallet. Ordered by the calendar (`compareAssetViews`): cover that ends
    // next comes first.
    const assetArrangement = await withAssetArrangement("home", () => {
        const built = buildAssetRows(
            policies.map((policy) => ({ ...policy, ownerKey: policy.ownerUserId })),
            t,
            lang,
            now
        )
        return {
            ungroupedIds: new Set(built.ungroupedIds),
            views: built.rows.map((row) => row.view).sort(compareAssetViews),
        }
    })
    const assetViews = assetArrangement?.views ?? []
    // A policy that insures no single thing (health, life, travel…) has no asset
    // row. It keeps the policy row this page always gave it — its own status, its
    // own analysis line, its own link — instead of disappearing behind a sentence
    // (REVIEW.md M6: a health policy ending in ten days was absent from the page).
    const HOME_POLICY_ROWS = 3
    const ungroupedPreview = assetArrangement
        ? previewPolicies.filter((policy) => assetArrangement.ungroupedIds.has(policy.id))
        : []
    const policyPreviewRow = (policy: (typeof policies)[number]) => {
        const status = getPolicyStatusView(policy, t, now)
        const named = policyTitle(policy, lang)
        const glyph = { Icon: getBranchIcon(normalizeBranch(policy.lineOfBusiness).id) }
        const state = resolvePolicyAnalysisState(policy, { deepAnalysisAvailable })
        const manual = !policy.documents.length && state === "pending" && (policy.acordData as { entryMethod?: string } | null)?.entryMethod === "manual"
        return <li key={policy.id}>
            <Link href={`/wallet/${policy.id}`} className="group flex min-h-16 items-start gap-3 rounded-lg py-3 focus-visible:outline-2 focus-visible:outline-primary">
                <span className="pw-card-chip mt-0.5" aria-hidden="true"><glyph.Icon className="h-4 w-4" strokeWidth={1.75} /></span>
                <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 text-sm font-semibold leading-snug text-foreground group-hover:underline">{names.get(policy.id)}</span>
                        <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-caption font-semibold ${status.pillClass}`}>{status.label}</span>
                    </span>
                    {named.detail && !names.get(policy.id)?.includes(named.detail) && <span className="mt-0.5 block text-caption text-muted-foreground">{named.detail}</span>}
                    <span className="mt-0.5 block text-caption text-muted-foreground">{manual ? experience.manualRecord : experience.analysisRow[state].replace('{plan}', deepAnalysisPlan)}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
            </Link>
        </li>
    }
    // Prevention brief: the blue Benefit Reminder, decided by the SAME resolver
    // /wellness uses — evidence-worded, hidden by the person's own choice.
    const checkupYear = Number(athensDate(new Date()).slice(0, 4))
    const healthActive = activePolicies.filter((p) => branchFamilyId(p.lineOfBusiness) === "health")
    const checkupUsages = healthActive.length
        ? await db.healthBenefitUsage.findMany({
            where: { userId: dbUser.id, benefit: "annual_checkup", year: { in: [checkupYear - 1, checkupYear] } },
            select: { policyKey: true, year: true, status: true, intent: true, remindAt: true, remindedAt: true },
        })
        : []
    const checkupStates = healthActive
        .map((p) => ({ policyId: p.id, ...resolveCheckupBenefit(p as any, pickCheckupUsage(checkupUsages, p.id, checkupYear), now) }))
        .filter((b) => b.showCard)
    const reviewCopy = walletReviewCopy[lang]
    const confirmedCheckup = checkupStates.find(b => b.state === "confirmed_by_document")
    const checkupHref = confirmedCheckup ? `/wellness#checkup-${confirmedCheckup.policyId}` : "/wellness#benefit"
    const firstOpenSetup = planStepViews.find((step) => step.state === "open") ?? null
    const howItWorks = { label: home.nextStepHow, href: "/help" }
    const classifiedGapCount =
        gapProvenanceCounts.legislative + gapProvenanceCounts.contractual + gapProvenanceCounts.market
    const nextLabel = next ? t.todo.cta.plan : reviewCopy.reviewNow
    // The same list «Ενέργειες» renders, from the same rows (lib/todo/build.ts), so the
    // step this page leads with is always the first one that page shows.
    const todo = buildTodo({
        review,
        policies: policies.map((p) => ({ ...p, documentCount: p.documents.length })),
        names,
        requests: openRequests,
        findings: liveGaps.filter(isReportableGap).length,
        language: lang,
        copy: t.todo,
        unreadReasons: t.policyholderExperience.analysisRow,
        deepAnalysisAvailable,
        now,
    })
    const lead = leadingTodo(todo, today)
    const unfinished = policies.some(needsScheduleReview)
    const waiting = [...todo.now, ...todo.soon, ...todo.anytime].filter((item) => item !== lead)
    // Findings and approaching end dates each have their own card on this page. Listing
    // them here too showed one renewal up to four times; the banner's link opens them all.
    const alsoWaiting = waiting.filter((item) => item.kind !== "findings" && item.kind !== "ending").slice(0, 3)
    const allActions = waiting.length > 0
        ? { label: t.todo.more.replace('{count}', String(waiting.length + 1)), href: "/recommendations" }
        : null
    const nextStep: NextStepView | null = !hasPolicies && !lead ? null : lead ? {
        id: NEXT_STEP_ICON[lead.kind], title: lead.title, body: [lead.context, lead.when?.label].filter(Boolean).join(" · "),
        cta: t.todo.cta[lead.kind], href: lead.href ?? "/recommendations", how: allActions,
    } : confirmedCheckup ? {
        id: "checkup", title: home.checkupNudgeTitle, body: home.checkupNudgeBody,
        cta: reviewCopy.checkupAction, href: checkupHref, how: null,
    } : activePolicies.length && (protectionProfileRow?.completedAt || protectionProfileRow?.skippedAt || legacyOnboardingCompleted || !firstOpenSetup) ? {
        id: "monthly", title: next?.title ?? reviewCopy.monthly, body: next ? describe(next) : reviewCopy.reviewLead,
        cta: nextLabel, href: next?.href ?? "/review", how: null,
    } : firstOpenSetup ? {
        id: firstOpenSetup.id, title: home.nextStepTitle, body: firstOpenSetup.description ?? "",
        cta: firstOpenSetup.title, href: firstOpenSetup.href, how: howItWorks,
    } : null

    // The attention card's lead sentence and its one door — only when there is
    // something classified (or listed) to see. Under-review findings are
    // disclosed by the tally without a number and never headline a card.
    const attentionLead = classifiedGapCount > 0 ? home.alertLead : null
    const attentionCta =
        classifiedGapCount > 0 ? { label: home.alertCta, href: "/protection" }
        : attentionItems.length > 0 ? { label: home.quickActionRecommendations, href: "/recommendations" } : null

    // One destination, one door (§11 metric 7): the preventive card and the
    // quick actions stand down wherever the banner or the attention card
    // already offers the same page.
    const offeredHrefs = new Set<string>()
    if (nextStep) offeredHrefs.add(nextStep.href)
    if (lead && waiting.length > 0) offeredHrefs.add("/recommendations")
    if (attentionCta) offeredHrefs.add(attentionCta.href)

    // The preventive card: body from what is true, destination where the body
    // points. With recommendations it invites the reader to them; without, it
    // says what will happen and points at the protection surface.
    const preventiveCandidate = !hasPolicies
        ? null
        : activeRecommendations.length > 0
            ? { title: home.preventiveTitle, body: home.preventiveBodyWithRecs, cta: home.preventiveCta, href: "/recommendations" }
            : { title: home.preventiveTitle, body: home.preventiveBodyNoRecs, cta: home.preventiveCtaNoRecs, href: "/protection" }
    const preventive = preventiveCandidate && !offeredHrefs.has(preventiveCandidate.href) ? preventiveCandidate : null

    const checkupNudge = checkupStates.length > 0 && nextStep?.id !== "checkup" && !offeredHrefs.has("/wellness")
        ? {
            kicker: t.wellness.benefit.kicker,
            title: home.checkupNudgeTitle,
            body: confirmedCheckup ? home.checkupNudgeBody : home.checkupNudgeBodyUnconfirmed,
            cta: t.wellness.benefit.homeCta,
            href: checkupHref,
        }
        : null
    if (checkupNudge || nextStep?.id === "checkup") offeredHrefs.add("/wellness")
    if (preventive) offeredHrefs.add(preventive.href)

    const quickActions: QuickAction[] = [
        ...(!hasPolicies && !full ? [{ id: "add", href: "/wallet/add", label: home.quickActionAdd, icon: Upload }] : []),
        ...(deepAnalysisAvailable ? [{ id: "gaps", href: "/protection", label: home.quickActionGaps, icon: ShieldAlert }] : []),
        { id: "recommendations", href: "/recommendations", label: home.quickActionRecommendations, icon: Lightbulb },
        { id: "reminders", href: "/account/notifications", label: home.quickActionReminders, icon: Bell },
    ].filter((action) => !offeredHrefs.has(action.href))

    // The page's headline: what the wallet holds, as counts the reader can check.
    const overview = (
        <ProtectionStatusHero
            hasPolicies={hasPolicies}
            facts={facts}
            areasLine={areasLine}
            openRecommendationCount={activeRecommendations.length}
            premium={premiumKpi}
            language={lang}
            labels={{
                kicker: home.heroKicker,
                // No «Έλεγχος της προστασίας μου» here: the attention card owns
                // the door to /protection.
                emptyTitle: home.heroEmptyTitle,
                emptyBody: home.heroEmptyBody,
                emptyCta: home.heroEmptyCta,
            }}
        />
    )

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page-wide px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                <header className="mb-5 max-w-2xl">
                    <h1 id="dashboard-title" className="pw-holder-title">{experience.homeTitle}</h1>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{hasPolicies ? pageLead : experience.homeLead}</p>
                </header>
                {/* Three blocks, so a phone reads situation → problem → dates and people →
                    optional setup, while a desktop puts the second block in the rail. */}
                <div className="grid items-start gap-5 xl:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
                    <div className="min-w-0 space-y-5">
                        {openReview && getReviewPolicy(openReview.trigger) && <RiskReviewCard
                            review={{ id: openReview.id, trigger: openReview.trigger, dueAt: openReview.dueAt.toISOString(), findingsAtOpen: openReview.findingsAtOpen }}
                            label={getReviewPolicy(openReview.trigger)!.label} reason={getReviewPolicy(openReview.trigger)!.reason} />}
                        <PaymentFailedNotice contract={contract} language={lang} />
                        {nextStep && <NextStepBanner step={nextStep} />}
                        {hasPolicies && <ReviewLinks lang={lang} />}
                        {hasPolicies && <div id="overview">{overview}</div>}
                        {alsoWaiting.length > 0 && (
                            <section className="pw-card pw-pad" aria-labelledby="home-todo">
                                <CardHead icon={ListTodo} title={t.recommendationsPage.title} id="home-todo" />
                                <div className="mt-2"><TodoRows items={alsoWaiting} copy={t.todo} /></div>
                            </section>
                        )}
                        {assetViews.length > 0 ? <HomeAssetsSection
                            views={assetViews}
                            hasMorePolicies={ungroupedPreview.length > HOME_POLICY_ROWS}
                            copy={t.assets}
                            allPoliciesLabel={experience.allPolicies}
                            addLabel={home.quickActionAdd}
                            capacityNotice={capacityNotice}
                        >
                            {ungroupedPreview.length > 0 && <ul className="divide-y divide-border" data-testid="home-ungrouped-policies">
                                {ungroupedPreview.slice(0, HOME_POLICY_ROWS).map(policyPreviewRow)}
                            </ul>}
                        </HomeAssetsSection> : hasPolicies ? <section className="pw-card pw-pad" aria-labelledby="home-policies-heading">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 id="home-policies-heading" className="text-body-lg font-semibold tracking-tight">{experience.policies}</h2>
                                <Link href="/wallet" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline dark:text-mint">{experience.allPolicies}</Link>
                            </div>
                            <ul className="mt-1 divide-y divide-border">
                                {previewPolicies.slice(0, HOME_POLICY_ROWS).map(policyPreviewRow)}
                            </ul>
                            {capacityNotice ?? <Link href="/wallet/add" className="pw-soft-button mt-2">{home.quickActionAdd}</Link>}
                        </section> : null}
                        {/* B9: what family wallets share — after the person's own
                            policies, and FIRST when they hold none, above the
                            invitation to add their own. */}
                        <SharedWithYouCard
                            wallets={sharedWithYou?.wallets ?? []}
                            labels={{
                                title: home.sharedWithYouTitle,
                                lead: home.sharedWithYouLead,
                                countOne: home.sharedWithYouCountOne,
                                countMany: home.sharedWithYouCountMany,
                            }}
                        />
                        {/* An empty wallet has one job: the first policy. The guides follow it. */}
                        {!hasPolicies && <div id="overview">{overview}</div>}
                        {!hasPolicies && <ReviewLinks lang={lang} />}
                        {carriedPlan && <CarriedPlanCard planId={carriedPlan} billingPeriod={carriedBilling} />}
                        <section id="prevention" aria-label={experience.prevention} className="space-y-5 scroll-mt-20">
                            <div id="attention" className="scroll-mt-20"><AttentionList
                                items={attentionItems}
                                totalCount={activeRecommendations.length}
                                // A6: no all-clear over nothing assessed, and no card
                                // at all over an empty wallet.
                                assessedCount={portfolioInput.assessed}
                                openFindingCount={liveGaps.length}
                                policyCount={policies.length}
                                language={lang}
                                lead={[attentionLead, experience.findingsCaveat].filter(Boolean).join(' ')}
                                cta={attentionCta}
                                tally={
                                    <CoverageGapsWidget
                                        variant="embedded"
                                        counts={gapProvenanceCounts}
                                        // B1.5: a zero tally names its denominator — how many
                                        // policies were assessed and how many it left out.
                                        assessment={{
                                            assessedPolicies: portfolioInput.assessed,
                                            excludedPolicies: portfolioInput.total - portfolioInput.assessed,
                                        }}
                                        labels={{
                                            kicker: home.gapsKicker,
                                            noGaps: home.noGaps,
                                            noGapsAmongAssessedOne: home.noGapsAmongAssessedOne,
                                            noGapsAmongAssessedMany: home.noGapsAmongAssessedMany,
                                            assessmentExcludedOne: home.assessmentExcludedOne,
                                            assessmentExcludedMany: home.assessmentExcludedMany,
                                            noGapsNothingAssessed: deepAnalysisAvailable ? home.noGapsNothingAssessed : home.noGapsNotInPlan,
                                            provenance: {
                                                legislative: t.provenance.legislative,
                                                contractual: t.provenance.contractual,
                                                market: t.provenance.market,
                                            },
                                            underReviewOmitted: t.provenance.underReviewSummaryOmitted,
                                            underReviewLink: t.provenance.underReviewLink,
                                            // `severityNote` and `recPriorityNote` are the
                                            // same sentence authored under two keys, and the
                                            // attention list below states it. Passing null
                                            // renders it once per page.
                                            note: null,
                                            groupLabel: home.severityGroupLabel,
                                        }}
                                    />
                                }
                                labels={{
                                    kicker: attentionItems.length || classifiedGapCount ? home.attentionKicker : home.gapsKicker,
                                    viewAll: home.viewAllActions,
                                    emptyTitle: home.attentionEmptyTitle,
                                    emptyTitleOne: home.attentionEmptyTitleOne,
                                    emptyBody: home.attentionEmptyBody,
                                    priorityNote: classifiedGapCount ? home.recPriorityNote : t.recommendationsPage.checkCover,
                                }}
                            />
</div>
                            {nextStep?.id === "checkup" ? null : checkupNudge ? <CheckupNudgeCard {...checkupNudge} /> : <Link href={currentBenefit ? `/wellness#${currentBenefit.id}` : "/wellness#benefit"} className="pw-card pw-pad group flex items-start gap-3 transition-colors hover:border-primary/40">
                                <span className="pw-card-chip" aria-hidden="true"><HeartPulse className="h-4 w-4" strokeWidth={1.75} /></span>
                                <span className="min-w-0 flex-1">
                                    <h2 className="text-body-lg font-semibold leading-snug tracking-tight">{experience.benefits}</h2>
                                    <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{currentBenefit ? currentBenefit.title[lang] : experience.benefitsLead}</span>
                                    {currentBenefit && <span className="mt-1 block text-caption text-muted-foreground">{t.prevention[currentBenefit.state]}</span>}
                                    <span className="mt-2 block text-sm font-semibold text-primary group-hover:underline dark:text-mint">{experience.benefitsAction}</span>
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
                            </Link>}
                        </section>
                    </div>
                    <aside className="min-w-0 space-y-5 xl:row-span-2">
                        <div id="renewals" className="scroll-mt-20">
                            <RenewalsTimelineCard
                                items={renewalItems}
                                totalCount={upcomingRenewals.length}
                                year={{ href: "/wallet/year", label: decisionCopy[lang].entry.year }}
                                hasPolicies={policies.length > 0}
                                showUpgradeTeaser={isFreeTier && !entitlements.limits.notifications && !carriedPlan && upcomingRenewals.length > 0}
                                labels={{
                                    kicker: home.renewalTimeline,
                                    policiesSuffixOne: home.policiesSuffixOne,
                                    policiesSuffix: home.policiesSuffix,
                                    trackExpirationsTitle: home.trackExpirationsTitle,
                                    trackExpirationsBody: home.trackExpirationsBody,
                                    noExpirationsTitle: unfinished ? t.wallet.reviewTitle : home.noExpirationsTitle,
                                    showRest: home.renewalsShowRest,
                                    noExpirationsBody: unfinished ? t.wallet.reviewSchedule : home.noExpirationsBody,
                                }}
                            />
                        </div>
                        <div id="support" className="space-y-5">
                            <AdvisorSupportRow
                                agentConnected={Boolean(customerRelationship)}
                                agentName={agentName || null}
                                pendingRelationshipId={advisorPending ? customerRelationship!.id : null}
                                labels={{
                                    title: home.advisorTitle,
                                    agentStatus: home.agentStatus,
                                    // A12: a request the person has not accepted is never «Συνδεδεμένος».
                                    agentLine: customerRelationship
                                        ? (advisorPending ? home.agentPending : home.agentConnected).replace('{name}', agentName)
                                        : home.noAgent,
                                    hint: customerRelationship ? (advisorPending ? home.advisorPendingHint : home.advisorConnectedHint) : home.advisorNoneHint,
                                    cta: customerRelationship ? home.advisorOpen : home.advisorConnect,
                                    helpTitle: home.helpTitle,
                                    helpOpen: home.helpOpen,
                                }}
                            />
                        </div>
                        <QuickActions title={home.quickActionsTitle} actions={quickActions} />
                        <details id="activity" className="pw-card pw-pad">
                            <summary className="min-h-11 text-body-lg font-semibold tracking-tight">{experience.activity}</summary>
                            <div className="mt-4 space-y-5 [&_.pw-card]:border-0 [&_.pw-card]:shadow-none [&_.pw-pad]:p-0">                            <RecentChangesWidget
                                changes={recentChanges}
                                labels={{
                                    kicker: home.recentChangesKicker,
                                    empty: home.recentChangesEmpty,
                                    viewAll: home.recentChangesViewAll,
                                    explained: home.recentChangesExplained,
                                }}
                            />

                            {/* The standing watch. Non-entitled accounts see what
                                monitoring IS — future tense, no fabricated signals. */}
                            {monitorEntitled && monitorSignals ? (
                                <ProtectionMonitorCard
                                    signals={monitorSignals}
                                    lastCheckedLabel={monitorLastCheckedLabel}
                                    labels={{
                                        kicker: home.monitorKicker,
                                        notYetAssessed: home.monitorNotAssessed,
                                        detailsLink: home.monitorDetailsLink,
                                    }}
                                />
                            ) : !monitorEntitled ? (
                                <UpgradeTriggerCard
                                    featureKey="protection_monitoring"
                                    triggerSource="home_protection_monitor"
                                    returnTo="/dashboard"
                                />
                            ) : null}

</div>
                        </details>
                    </aside>
                    <div className="min-w-0 space-y-5 xl:col-start-1">
                        {hasPolicies && <BranchCoverageMap
                            entries={coverageMapEntries}
                            labels={{ kicker: home.coverageMapKicker, viewAll: home.viewAllBranches }}
                        />}
                        <details id="plan" className="pw-card pw-pad">
                            <summary className="min-h-11 text-body-lg font-semibold tracking-tight">{experience.personalize}</summary>
                            <div className="mt-4 space-y-5 [&_.pw-card]:border-0 [&_.pw-card]:shadow-none [&_.pw-pad]:p-0">
                                {protectionCard}
                                {planCard}
                                <LifeEventPromptCard chips={lifeEventChips} labels={{ kicker: home.lifeEventKicker, body: home.lifeEventBody, cta: home.lifeEventCta }} />
                            </div>
                        </details>
                    </div>
                </div>
            </div>
        </div>
    )
}
