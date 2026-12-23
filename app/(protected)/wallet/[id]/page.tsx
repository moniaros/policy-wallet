export const runtime = 'nodejs'

import { documentDisplayLabel } from "@/lib/wallet/document-label"
import { recommendationsForPolicy } from "@/lib/wallet/policy-recommendations"
import { scrubRenderableText } from '@/lib/wallet/policy-identity'
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { OPEN_THREAD_STATUSES } from "@/lib/services/collaboration.service"
import { manualAnalysisAction } from "@/lib/wallet/analysis-state"
import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import { getStatusColor, getStatusColorOnDark, getStatusLabel, resolvePolicyLifecycle } from "@/lib/policy-status"
import { getPolicyShares } from "../actions"
import { openShareInvites } from "@/lib/invites/share-invites"
import { getTranslations } from "@/lib/i18n"
import { getAIUsageStats } from "../actions"
import { PolicyDetailsClient } from "./PolicyDetailsClient"
import { isAgentRole } from "@/lib/auth/require-agent"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { normalizeRemindersSent } from "@/lib/wallet/policy-detail"
import { OPEN_GAP_STATUSES } from "@/lib/wallet/gap-status"
import { attemptedRuleCountOf, describeFindingsProvenance, findingsProvenanceLine, formatProvenanceDate } from "@/lib/gaps/findings-provenance"
import { composeFindings } from "@/lib/gaps/composition"
import { extractionConfirmation, resolveRecordStatus } from "@/lib/wallet/record-status"
import { FREE_LIFETIME_QUESTIONS } from "@/lib/monetization/feature-gates"
import { resolveGlossaryHint, resolvePolicyGlossaryHints } from "@/lib/glossary/hints"
import { canReportFinding } from "@/lib/gaps/gap-rows"
import {
    computeReportUnlocked,
    lockedGapIds,
    withoutPaidProse,
    dedupeGaps,
    resolveGapContent,
    type GapReportItem,
} from "@/lib/wallet/gap-report"
import { branchFamilyId } from "@/lib/insurance/taxonomy"
import {
    findSameSubjectOverlap,
    insuredSubject,
    overlapPartnerLabel,
    type PortfolioPolicyFacts,
} from "@/lib/services/gap-engine/portfolio-rules"
import { displayPersonName, policyLabel } from '@/lib/wallet/policy-identity'
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

/** The model's stored prose, with policy placeholders and fixture tokens redacted; null stays null. */
import { differentialFromDocuments } from "@/lib/wallet/renewal-compare"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"

const scrubProse = (text: string | null | undefined) => (text ? scrubRenderableText(text) : null)

export default async function PolicyDetailPage({
    params
}: {
    params: Promise<{ id: string }>
}) {
    const { id: policyId } = await params
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)

    const [policy, sharesResult, openInvites, aiUsageStats, entitlements, renewalRows] = await Promise.all([
        db.policy.findUnique({
            where: { id: policyId },
            include: {
                documents: {
                    orderBy: { uploadedAt: 'desc' },
                    // Display fields ONLY. `include` shipped the whole row to
                    // the browser — fileUrl, storageBucket, storageKey, the
                    // uploader's id and the cached extraction — as props on a
                    // client component. None of it is renderable (every read
                    // goes through the authorized endpoint by document id), and
                    // handing the client a storage locator is exactly what
                    // "never expose raw storage URLs" is about.
                    select: {
                        id: true,
                        fileSize: true,
                        uploadedAt: true,
                        documentKind: true,
                        effectiveFrom: true,
                        effectiveTo: true,
                        supersededById: true,
                        source: true,
                        mimeType: true,
                    },
                },
                // The coverage section's fallback used to fire on "no coverage
                // details" alone and always said "re-analyse". That conflates a
                // policy never analysed, one whose run FAILED, and one analysed
                // fine whose document simply had no extractable detail — and in
                // the last case re-running spends metered analysis to produce
                // the same nothing. Load the latest run so each state can speak
                // for itself.
                analysisRuns: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    // blockedReason distinguishes a GATED run (paywall / missing
                    // consent) from a genuine failure — the coverage section must
                    // not tell a blocked run to "re-analyse / upload a clearer copy".
                    select: { id: true, status: true, createdAt: true, finishedAt: true, blockedReason: true, attemptedRules: true },
                },
                gapInstances: {
                    // Match home / coverage-insights: 'open' alone under-counted,
                    // dropping rule-detected and acknowledged gaps from the report.
                    where: { status: { in: [...OPEN_GAP_STATUSES] }, supersededAt: null },
                    include: { definition: true, analysisRun: { select: { id: true, finishedAt: true } } }
                }
            }
        }),
        getPolicyShares(policyId).catch(error => {
            console.error("Failed to load policy shares:", error)
            return []
        }),
        db.invite.findMany({
            where: openShareInvites(dbUser.id, policyId),
            orderBy: { createdAt: 'desc' },
            select: { id: true, inviteeEmail: true, requestedPermissions: true, expiresAt: true },
        }),
        getAIUsageStats(),
        resolveUserEntitlements(dbUser.id),
        db.policyRenewal.findMany({
            where: { policyId },
            orderBy: { policyEndDate: 'desc' },
            take: 5
        })
    ])

    if (!policy) {
        notFound()
    }

    // Authorization: owner, active policy-scoped grant, or a relationship-
    // connected agent (central rule in lib/policy-access).
    const { getPolicyAccess } = await import("@/lib/policy-access")
    const access = await getPolicyAccess(policyId, {
        id: dbUser.id,
        roles: dbUser.roles,
    })
    if (!access.canRead) {
        notFound()
    }
    const isOwner = access.isOwner

    const shares = sharesResult || []

    const freeQuestionsRemaining = isOwner && entitlements.tier === "free" && !isAgentRole(dbUser.roles)
        ? FREE_LIFETIME_QUESTIONS : null
    const analysisAction = manualAnalysisAction({
        tier: entitlements.tier, roles: dbUser.roles, canAnalyze: access.canAnalyze, documents: policy.documents,
    })

    // Lifecycle from the REAL (extracted) end date — never the DB column's
    // historical upload placeholder. daysUntilExpiry is null when no
    // trustworthy end date exists (no fabricated countdown).
    const lifecycle = resolvePolicyLifecycle(policy)
    const status = lifecycle.status
    // THE resolved end date — renewal history → extracted envelope → column,
    // decided once, here. The client used to re-derive this (and the day count)
    // with its own resolution order and raw UTC millisecond arithmetic, so the
    // status chip (Athens calendar) and the countdown beside it could disagree
    // by a day around Athens midnight. Status, expiry and countdown now all
    // come from this one call. See lib/policy-status.ts.
    const resolvedEndDate = lifecycle.endDate ? lifecycle.endDate.toISOString() : null
    const statusColor = getStatusColor(status)
    // The hero is dark in both themes; its chip needs the on-dark palette.
    const statusColorOnDark = getStatusColorOnDark(status)
    const statusLabel = getStatusLabel(status, language)
    const daysLeft = lifecycle.daysUntilExpiry

    // B0.3: which run these findings come from, and whether the latest attempt
    // is that run. A failed re-run must not present the previous run's rows as
    // current — the line says so, dated, on every surface that shows them.
    const latestAttempt = policy.analysisRuns[0] ?? null
    const lastCompletedRun =
        latestAttempt && (latestAttempt.status === 'completed' || latestAttempt.status === 'completed_with_warnings')
            ? latestAttempt
            : await db.policyAnalysisRun.findFirst({
                  where: { policyId, status: { in: ['completed', 'completed_with_warnings'] } },
                  orderBy: { finishedAt: 'desc' },
                  select: { id: true, status: true, finishedAt: true, createdAt: true, attemptedRules: true },
              })
    const findingsProvenance = findingsProvenanceLine(
        describeFindingsProvenance(
            policy.gapInstances.map((g) => ({ analysisRunId: g.analysisRunId, runFinishedAt: g.analysisRun?.finishedAt ?? null })),
            latestAttempt ? { ...latestAttempt, attemptedRuleCount: attemptedRuleCountOf(latestAttempt.attemptedRules) } : null,
            lastCompletedRun ? { ...lastCompletedRun, attemptedRuleCount: attemptedRuleCountOf(lastCompletedRun.attemptedRules) } : null,
        ),
        t.gapProvenance,
        language,
    )

    // B2: two lines, two denominators, over the completed run's attempted-rule
    // plan at its catalogue version. The live rows are the rules that fired.
    const attemptedPlan = (lastCompletedRun?.attemptedRules ?? null) as { slugs?: unknown; catalogueVersion?: unknown } | null
    const composition = composeFindings({
        lineOfBusiness: policy.lineOfBusiness,
        acordData: policy.acordData,
        firedSlugs: policy.gapInstances.map((g) => g.definition.slug),
        // V3: a completed run with no plan renders the dated pre-plan state, never nothing.
        completedRun: lastCompletedRun
            ? {
                  finishedAt: lastCompletedRun.finishedAt ?? lastCompletedRun.createdAt ?? null,
                  dateLabel: formatProvenanceDate(lastCompletedRun.finishedAt ?? lastCompletedRun.createdAt ?? null, language),
              }
            : null,
        attempted:
            attemptedPlan && Array.isArray(attemptedPlan.slugs) && typeof attemptedPlan.catalogueVersion === 'string'
                ? { slugs: attemptedPlan.slugs.filter((s): s is string => typeof s === 'string'), catalogueVersion: attemptedPlan.catalogueVersion }
                : null,
    })

    // B1: the record status — where the work on this record has got to. Never
    // derived from the number of findings; `confirmed` waits for C1.
    const recordStatus = resolveRecordStatus({
        lifecycleStatus: status,
        policyStatus: policy.status,
        latestRun: latestAttempt ? { status: latestAttempt.status, blockedReason: latestAttempt.blockedReason ?? null } : null,
        // The advisor's confirmation, from the extraction envelope — never invented, never ignored (A-06).
        ...extractionConfirmation(policy.acordData),
    })

    // Gap report items: dedupe DB-level slug twins and resolve Greek/English
    // titles + grouping dimensions server-side (unknown slugs are Sentry-
    // reported here, ad-blocker-proof). The pipeline's raw English titles
    // never reach the client.
    const allGapReportItems: GapReportItem[] = dedupeGaps(policy.gapInstances).map((gap) => ({
        id: gap.id,
        slug: gap.normalizedSlug,
        reportable: canReportFinding(gap),
        duplicateIds: gap.duplicateIds,
        // Drives the free-tier preview boundary: the most severe gaps stay
        // unlocked, so a critical gap is never the one hidden behind the paywall.
        severity: (gap.severity as GapReportItem["severity"]) ?? null,
        // Evidence ladder chip: Πιθανό / Επιβεβαιωμένο / Εγκεκριμένο από σύμβουλο.
        validationState: gap.validationState ?? 'probable',
        content: resolveGapContent(gap.definition?.slug || "", {
            lineOfBusiness: policy.lineOfBusiness,
            aiExplanationEl: gap.aiExplanationEl,
            aiExplanation: gap.aiExplanation,
        }),
        // The model's prose through the placeholder scrub (real names stay).
        aiExplanation: scrubProse(gap.aiExplanation),
        aiExplanationEl: scrubProse(gap.aiExplanationEl),
        aiSuggestion: scrubProse(gap.aiSuggestion),
        aiSuggestionEl: scrubProse(gap.aiSuggestionEl),
    }))
    const reportConcepts = new Set(allGapReportItems.map((item) => item.content.concept))

    // Free-tier owners see the first gaps only until the €3 unlock or an
    // upgrade; agents/viewers always get the full report (unchanged).
    const reportUnlocked = computeReportUnlocked({
        isOwner,
        tier: entitlements.tier,
        reportUnlockedAt: policy.reportUnlockedAt,
    })
    // What has not been paid for never reaches the page payload.
    const lockedIds = lockedGapIds(allGapReportItems, reportUnlocked)
    const gapReportItems = allGapReportItems.map((item) => (lockedIds.has(item.id) ? withoutPaidProse(item) : item))

    // A duplicate of this policy was uploaded by the other party (agent vs
    // policyholder). Merging needs this viewer's consent — never silent.
    let mergeRequest: {
        id: string
        requestedByLabel: string
        policyLabel: string
    } | null = null
    try {
        const { getPendingMergeRequests } = await import("@/lib/services/policy-merge.service")
        const pending = await getPendingMergeRequests(dbUser.id)
        const forThisPolicy = pending.find(
            (request) =>
                request.existingPolicy.id === policyId || request.incomingPolicy.id === policyId
        )
        if (forThisPolicy) {
            mergeRequest = {
                id: forThisPolicy.id,
                requestedByLabel:
                    displayPersonName(forThisPolicy.requestedBy.name) ||
                    forThisPolicy.requestedBy.email ||
                    "",
                policyLabel: policyLabel(forThisPolicy.existingPolicy),
            }
        }
    } catch (error) {
        console.error("Failed to load merge requests:", error)
    }

    // Related recommendations (owner only): reuse the persisted gap-engine
    // output with exact source-policy provenance. Read-only — the
    // engine itself is not re-run here. Policy-derived recommendations that
    // already render as gap cards above are dropped — the same finding must
    // not appear twice. Profile/portfolio suggestions stay on /recommendations.
    let relatedRecommendations: Array<Record<string, unknown>> = []
    if (isOwner) {
        try {
            // Enriched, not raw: the card renders evidence, urgency, the
            // advisor angle and the customer benefit, and the raw row read
            // leaves all four null.
            const { getEnrichedRecommendations, policyGapConcept } = await import("@/lib/services/gap-engine")
            const recommendations = (await getEnrichedRecommendations(dbUser.id)).filter((r) => {
                const concept = policyGapConcept(r.ruleId)
                if (concept === null) return true // profile/portfolio rule — always shown
                return !reportConcepts.has(concept)
            })
            // A category match is not policy provenance. Portfolio suggestions stay
            // on /recommendations; this section promises this exact policy.
            relatedRecommendations = recommendationsForPolicy(recommendations, policy.id)
                .slice(0, 4)
                .map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))
        } catch (error) {
            console.error("Failed to load related recommendations:", error)
        }
    }

    // Same-subject overlap for the brief — the engine's own duplicate rule
    // projected onto this one policy (owner only; an unchecked branch renders
    // "not checked", never an implied all-clear). Sibling fetch runs only when
    // the document names a checkable subject (plate / address).
    const policyFacts: PortfolioPolicyFacts = {
        id: policy.id,
        lineOfBusiness: policy.lineOfBusiness,
        status: policy.status,
        insurerName: policy.insurerName,
        policyNumber: policy.policyNumber,
        startDate: policy.startDate,
        // The rules count from the RESOLVED end (C-01b) — the same call the head renders.
        coverageEndDate: resolvePolicyLifecycle(policy).endDate ?? policy.endDate,
        acordData: policy.acordData,
    }
    const overlapSubject = isOwner ? insuredSubject(policyFacts) : null
    let overlapFinding: { partnerLabel: string } | null = null
    if (overlapSubject) {
        try {
            const siblings = await db.policy.findMany({
                where: { ownerUserId: policy.ownerUserId, id: { not: policy.id } },
                select: {
                    id: true,
                    lineOfBusiness: true,
                    status: true,
                    insurerName: true,
                    policyNumber: true,
                    startDate: true,
                    endDate: true,
                    acordData: true,
                },
            })
            const overlap = findSameSubjectOverlap(
                policyFacts,
                siblings.map((s): PortfolioPolicyFacts => ({ ...s, coverageEndDate: resolvePolicyLifecycle(s).endDate ?? s.endDate }))
            )
            if (overlap) {
                overlapFinding = { partnerLabel: overlapPartnerLabel(overlap.partner) }
            }
        } catch (error) {
            console.error("Failed to check same-subject overlap:", error)
        }
    }

    let relationshipId: string | null = null
    let gapAdvisorName: string | null = null
    if (isOwner) {
        // Only an advisor who can already SEE this policy may be addressed
        // about it — the same rule the send side applies (resolvePolicyAdvisors).
        const { resolvePolicyAdvisors } = await import("@/lib/agent-visibility")
        const advisors = await resolvePolicyAdvisors(policy)
        relationshipId = advisors[0]?.relationshipId ?? null
        if (advisors[0] && gapReportItems.length && entitlements.limits.agentCollaboration) {
            const [advisor, threads] = await Promise.all([
                db.user.findUnique({ where: { id: advisors[0].agentUserId }, select: { name: true } }),
                db.collaborationThread.findMany({
                    where: {
                        policyId, relationshipId: advisors[0].relationshipId, category: "coverage_gap",
                        linkedGapInstanceId: { in: gapReportItems.filter(item => item.reportable).map(item => item.id) },
                        status: { in: [...OPEN_THREAD_STATUSES] },
                    },
                    select: { id: true, linkedGapInstanceId: true },
                    orderBy: { lastActivityAt: "desc" },
                }),
            ])
            gapAdvisorName = displayPersonName(advisor?.name) || t.analysis.actions.yourAdvisor
            const byGap = new Map(gapReportItems.map(item => [item.id, item]))
            for (const thread of threads) {
                const item = thread.linkedGapInstanceId && byGap.get(thread.linkedGapInstanceId)
                if (item) item.openThreadId ??= thread.id
            }
        }
    } else {
        const rel = await db.customerRelationship.findFirst({
            where: {
                policyholderUserId: policy.ownerUserId,
                agentUserId: dbUser.id,
            },
            select: { id: true },
        })
        relationshipId = rel?.id || null
    }

    const serializedShares = Array.isArray(shares) ? shares.map(s => ({
        ...s,
        grantedAt: s.grantedAt?.toISOString() ?? null
    })) : []

    const pendingShares = openInvites.map(i => ({
        id: i.id,
        email: i.inviteeEmail,
        permissions: i.requestedPermissions === "edit" ? "edit" as const : "view" as const,
        expiresAt: i.expiresAt.toISOString(),
    }))

    // Renewal-reminder trail written by the renewal-check cron.
    const serializedRenewals = renewalRows.map(r => ({
        id: r.id,
        policyEndDate: r.policyEndDate.toISOString(),
        status: r.status,
        outcome: r.outcome,
        lastReminderAt: r.lastReminderAt?.toISOString() || null,
        remindersSent: normalizeRemindersSent(r.remindersSent)
    }))

    // Spec v2 §10.3: the viewer's own note and the compare-with-previous view.
    const [viewerNote, chainDocs] = await Promise.all([
        db.policyNote.findUnique({ where: { policyId_userId: { policyId, userId: dbUser.id } }, select: { body: true } }),
        db.policyDocument.findMany({
            where: { policyId, supersededById: null, extractedAt: { not: null } },
            select: { id: true, uploadedAt: true, documentKind: true, effectiveFrom: true, extractionCache: true },
        }),
    ])
    const renewalDifferential = differentialFromDocuments(chainDocs, policy.policyNumber)
    // Owner decision 2026-09-24: the insurer's VERIFIED call centre, used only
    // when the document states no number of its own (the client decides).
    const insurerCallCentre = matchVerifiedCallCentre(await loadCatalogueInsurers(), policy.insurerName)

    const serializedPolicy = {
        ...policy,
        startDate: policy.startDate.toISOString(),
        endDate: policy.endDate.toISOString(),
        createdAt: policy.createdAt.toISOString(),
        updatedAt: policy.updatedAt.toISOString(),
        lastAnalyzedAt: policy.lastAnalyzedAt?.toISOString() || null,
        reportUnlockedAt: policy.reportUnlockedAt?.toISOString() || null,
        premiumAmount: policy.premiumAmount ? Number(policy.premiumAmount) : null,
        verified: (() => {
            const ext = (policy.acordData as any)?.extraction
            if (!ext) return false
            return !(
                ext.requiresReview ||
                (typeof ext.confidence?.overall === 'number' && ext.confidence.overall < 80) ||
                (Array.isArray(ext.missingCriticalFields) && ext.missingCriticalFields.length > 0)
            )
        })(),
        reviewState: (() => {
            const state = (policy.acordData as any)?.extraction?.reviewState
            return state === 'unconfirmed' || state === 'confirmed' || state === 'flagged' ? state : null
        })(),
        premiumCurrency: policy.premiumCurrency,
        documents: policy.documents.map(({ source: _source, ...d }) => ({
            ...d,
            // The stored upload label predates extraction and the viewer's locale.
            fileName: documentDisplayLabel({
                documentKind: d.documentKind,
                lineOfBusiness: policy.lineOfBusiness,
                policyNumber: policy.policyNumber,
                effectiveFrom: d.effectiveFrom,
                effectiveTo: d.effectiveTo,
            }, language),
            uploadedAt: d.uploadedAt.toISOString(),
            effectiveFrom: d.effectiveFrom?.toISOString() ?? null,
            effectiveTo: d.effectiveTo?.toISOString() ?? null
        })),
        gapInstances: policy.gapInstances.map(g => lockedIds.has(g.id) ? withoutPaidProse(g) : g).map(g => ({
            ...g,
            detectedAt: g.detectedAt.toISOString(),
            resolvedAt: g.resolvedAt?.toISOString() || null,
            supersededAt: g.supersededAt?.toISOString() || null,
            analysisRun: g.analysisRun ? { id: g.analysisRun.id, finishedAt: g.analysisRun.finishedAt?.toISOString() || null } : null,
            definition: {
                ...g.definition,
                createdAt: g.definition.createdAt.toISOString(),
                updatedAt: g.definition.updatedAt.toISOString()
            }
        }))
    }

    return (
        <PolicyDetailsClient
            policy={serializedPolicy}
            viewerNote={viewerNote?.body ?? ""}
            renewalDifferential={renewalDifferential}
            insurerCallCentre={insurerCallCentre}
            findingsProvenance={findingsProvenance}
            composition={composition}
            recordStatus={recordStatus}
            serializedShares={serializedShares}
            pendingShares={pendingShares}
            aiUsageStats={aiUsageStats}
            statusLabel={statusLabel}
            resolvedEndDate={resolvedEndDate}
            lifecycleStatus={status}
            statusColor={statusColor}
            statusColorOnDark={statusColorOnDark}
            daysLeft={daysLeft}
            isOwner={isOwner}
            canReviewExtraction={isAgentRole(dbUser.roles) && access.canWrite}
            relationshipId={relationshipId}
            gapAdvisorName={gapAdvisorName}
            canHideGaps={access.canWrite}
            t={t}
            exclusionHint={resolveGlossaryHint('exairesi', language, t.wallet.policyDetailsPage.exclusionsTitle)}
            glossaryHints={resolvePolicyGlossaryHints(language, {
                // Each hint keeps the label the policy itself uses, so the
                // disclosure annotates the field rather than renaming it.
                deductible: t.coverageDetails.health.deductiblePerClaim,
                waitingPeriod: t.coverageDetails.health.waitingPeriods,
                greenCard: t.coverageDetails.motor.greenCard,
                roadside: t.coverageDetails.motor.roadsideAssistance,
                comprehensive: t.coverageDetails.motor.coverageTier,
                beneficiary: t.coverageDetails.life.beneficiaries,
                surrender: t.coverageDetails.life.surrenderValue,
                sumInsured: t.coverageDetails.home.insuredValue,
                underinsurance: t.coverageDetails.home.valueComparison,
                sublimit: t.wallet.policyDetailsPage.conditionTypes.sub_limit,
                copayment: t.wallet.policyDetailsPage.conditionTypes.co_payment,
                renewal: t.wallet.policyDetailsPage.renewalDateLabel,
            })}
            tier={entitlements.tier}
            tierLimits={entitlements.limits}
            relatedRecommendations={relatedRecommendations}
            renewals={serializedRenewals}
            analysisAction={analysisAction}
            freeQuestionsRemaining={freeQuestionsRemaining}
            gapReportItems={gapReportItems}
            reportUnlocked={reportUnlocked}
            mergeRequest={mergeRequest}
            overlapFinding={overlapFinding}
            overlapChecked={overlapSubject !== null}
        />
    )
}
