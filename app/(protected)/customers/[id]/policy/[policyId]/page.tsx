import { pageTitle } from "@/lib/i18n/page-title"
import { ReviewWorkspace } from "@/components/agent/ReviewWorkspace"
import { documentDisplayLabel } from "@/lib/wallet/document-label"
export const runtime = 'nodejs'

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import Link from "next/link"
import { calculatePolicyStatus, getStatusColor, getStatusLabel, resolvePolicyLifecycle } from "@/lib/policy-status"
import { AnalysisCard } from "@/app/(protected)/wallet/[id]/AnalysisCard"
import { CollaborationTimeline } from "@/components/collaboration/CollaborationTimeline"
import { ChevronRight, FileText, Shield } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { coverageAmounts } from "@/lib/wallet/coverage-amounts"
import { coverageTerms } from "@/lib/wallet/coverage-terms"
import { resolveStoredSummary } from "@/lib/wallet/summary-language"
import { getTranslations } from "@/lib/i18n"
import { attemptedRuleCountOf, describeFindingsProvenance, findingsProvenanceLine, formatProvenanceDate } from "@/lib/gaps/findings-provenance"
import { composeFindings } from "@/lib/gaps/composition"
import { extractionConfirmation, resolveRecordStatus } from "@/lib/wallet/record-status"
import { formatDate, formatDateTime, resolveLocale } from "@/lib/i18n/format"
import { branchFamilyId, getBranch, normalizeBranch } from "@/lib/insurance/taxonomy"
import { displayInsurerName, displayPolicyNumber, policyAssetIdentity } from '@/lib/wallet/policy-identity'
import { deriveInsuredNames } from '@/lib/wallet/insured-people'
import { dedupeGaps, resolveGapContent } from '@/lib/wallet/gap-report'
import { canReportFinding } from '@/lib/gaps/gap-rows'
import { resolveInsurerDisplay } from '@/lib/wallet/insurer-registry'
import { OPEN_GAP_STATUSES } from '@/lib/wallet/gap-status'
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

export const generateMetadata = pageTitle((t) => t.nav.policies)

export default async function AgentPolicyDetailPage({ params }: { params: Promise<{ id: string, policyId: string }> }) {
    const { id: customerId, policyId } = await params
    const { dbUser } = await getAuthenticatedUser()

    // 1. Verify access through the central policy authorization: usable
    // relationship OR an active grant scoped to THIS policy (previously any
    // single grant exposed every policy of the customer here).
    const { getPolicyAccess } = await import("@/lib/policy-access")
    const access = await getPolicyAccess(policyId, {
        id: dbUser.id,
        roles: dbUser.roles,
    })
    if (!access.canRead || access.policy?.ownerUserId !== customerId) {
        notFound()
    }

    // 2. Fetch Policy Details
    const policy = await db.policy.findUnique({
        where: {
            id: policyId,
            ownerUserId: customerId
        },
        include: {
            // Same order and the same six display fields as the customer's page
            // (wallet/[id]): a bare include re-loaded storage locators this page
            // never renders (PW-BRIDGE-01 A-14).
            documents: {
                orderBy: { uploadedAt: 'desc' },
                select: { id: true, fileName: true, fileSize: true, uploadedAt: true, documentKind: true, mimeType: true },
            },
            gapInstances: {
                // The LIVE set the customer's page reads: `supersededAt: null` alone
                // listed resolved and dismissed findings as current on the advisor's
                // side and fed them into the composition (PW-BRIDGE-01 A-15).
                where: { status: { in: [...OPEN_GAP_STATUSES] }, supersededAt: null },
                include: { definition: true, analysisRun: { select: { id: true, finishedAt: true } } }
            },
            analysisRuns: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { id: true, status: true, finishedAt: true, createdAt: true, attemptedRules: true },
            }
        }
    })

    if (!policy) {
        notFound()
    }

    // 3. Fetch Customer for Breadcrumbs + relationship for collaboration
    const [customer, relationship] = await Promise.all([
        db.user.findUnique({
            where: { id: customerId },
            select: { name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL }
        }),
        db.customerRelationship.findFirst({
            where: { agentUserId: dbUser.id, policyholderUserId: customerId },
            select: { id: true, agentUserId: true, activationStatus: true }
        })
    ])

    const status = calculatePolicyStatus(policy)
    const statusColor = getStatusColor(status)
    // Was getDaysUntilExpiry(policy.endDate) — the raw column, which
    // resolvePolicyLifecycle treats as its LAST fallback behind a renewal
    // re-upload and the extracted envelope. The status badge beside this
    // number already used the resolved date, so a renewed policy could show
    // "Active" next to a negative days-left. One source for both now.
    // ONE lifecycle call for status, end date and countdown (CLAUDE.md: never re-derive) — the end date
    // rendered below is the lifecycle's, not the raw column (A-04).
    const lifecycle = resolvePolicyLifecycle(policy)

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)
    // The status label in the ACCOUNT's language — it was computed before the language was resolved and
    // defaulted to Greek for every account (A-19).
    const statusLabel = getStatusLabel(status, language)
    // A placeholder number (PENDING-…) never renders (A-05): the identity module returns null and the page
    // says the value could not be read — the same words the customer reads.
    const shownPolicyNumber = displayPolicyNumber(policy.policyNumber)
    const unreadable = t.wallet.policyDetailsPage.valueUnreadable
    // The premium as the customer's view computes it (getPremiumAmount): the
    // extracted amount first, the column second — and the column is a Prisma
    // Decimal, so a `typeof … === "number"` test was false for every real policy
    // and rendered «Δεν διαβάστηκε» beside the customer's «312,40 €» (harness,
    // expired state, 2026-09-07).
    const extractedPremium = Number((policy.acordData as any)?.policy?.premium?.amount)
    const premiumNumber =
        Number.isFinite(extractedPremium) && extractedPremium > 0
            ? extractedPremium
            : policy.premiumAmount == null
              ? null
              : Number(policy.premiumAmount.toString())
    const hasPremium = premiumNumber !== null && Number.isFinite(premiumNumber) && premiumNumber > 0
    // The coverage type as the customer's view derives it (getCoverageType):
    // the envelope's line of business first, the column second.
    const coverageType: string = (policy.acordData as any)?.policy?.lineOfBusiness || policy.lineOfBusiness

    // "What is insured?" — the same primitive and the same words as the customer's
    // head (PolicyDetailsClientView → PolicyHead): the plate through the ONE
    // line→field map for motor, the first insured person otherwise. The value
    // keeps an extractor mask so the unreadable pipeline can say so (A-13).
    const insuredSubject =
        branchFamilyId(coverageType) === "motor"
            ? { label: t.wallet.policyDetailsPage.headInsuredVehicle, field: policyAssetIdentity({ lineOfBusiness: coverageType, acordData: policy.acordData }) }
            : { label: t.wallet.policyDetailsPage.headInsuredPerson, field: { value: deriveInsuredNames(policy.acordData)[0] ?? null, readable: true } }

    // The under-review figure the customer's report band states («— εκ των οποίων N
    // υπό αξιολόγηση»), on the advisor's side too, over the same live rows (A-17).
    // The customer's report LIST is not mounted here: the advisor's confirm action
    // lives in the analysis card's own list, and swapping lists would remove it.
    const findings = dedupeGaps(policy.gapInstances)
    // Titles in the reader's language, from the same authored content the owner reads — the column holds English.
    const branchContext = {
        lineOfBusiness: policy.lineOfBusiness,
    }
    const titledFindings = findings.map((gap) => {
        const content = resolveGapContent(gap.definition.slug, branchContext)
        return { ...gap, definition: { ...gap.definition, title: language === "el" ? content.titleEl : content.titleEn } }
    })
    const reportedCount = findings.filter(canReportFinding).length
    const underReviewCount = findings.length - reportedCount
    const pd = t.agentPages.policyDetail

    // B0.3: the run these findings come from, and whether the latest attempt is
    // that run — the intermediary must never read a failed re-run as a clean one.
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
    // B2: the same two lines the owner sees, over the same run and rows.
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
    // B1: the same record status the owner sees.
    const recordStatus = resolveRecordStatus({
        lifecycleStatus: status,
        policyStatus: policy.status,
        latestRun: latestAttempt
            ? { status: latestAttempt.status, blockedReason: (latestAttempt as { blockedReason?: string | null }).blockedReason ?? null }
            : null,
        // The advisor's confirmation, from the extraction envelope — never invented, never ignored (A-06).
        ...extractionConfirmation(policy.acordData),
    })
    const locale = resolveLocale(language)
    const branch = getBranch(policy.lineOfBusiness) ?? normalizeBranch(policy.lineOfBusiness)
    const isManagedByViewer = access.grantLevel === 'manage' || policy.createdByUserId === dbUser.id
    const returnHere = encodeURIComponent(`/customers/${customerId}/policy/${policyId}`)
    const editHref = `/wallet/${policyId}/edit?returnTo=${returnHere}`
    // Agent-only extraction review: offered while the AI-extracted data is
    // unconfirmed or flagged, to agents who can write to this policy. The
    // role check mirrors the review page's own gate — a non-agent write
    // grantee must not see a link that 404s.
    const { isAgentRole } = await import("@/lib/auth/require-agent")
    const reviewState = (policy.acordData as any)?.extraction?.reviewState
    const showReviewLink =
        isAgentRole(dbUser.roles) &&
        access.canWrite &&
        (reviewState === 'unconfirmed' || reviewState === 'flagged') &&
        policy.status !== 'analyzing'

    const insurerDisplay = displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName || policy.insurerName, branch.label[language])
    const customerName = customer ? presentCustomerIdentity(relationship, customer, 1).name : pd.breadcrumbLabel
    // The stored summary renders only in the language it is written in (lib/wallet/summary-language).
    const summary = resolveStoredSummary({ summary: policy.coverageSummary, acordData: policy.acordData, viewLanguage: language })
    // What the document covers, and apart from it what it names but does not
    // cover. The raw list put an excluded or declined benefit beside the covers.
    const { covered, outside } = coverageTerms(policy.acordData)
    const { summarize } = coverageAmounts(language, t.coverageDetails, policy.premiumCurrency)
    const facts = [
        { label: pd.policyId, value: shownPolicyNumber ?? unreadable, key: "policy.policyNumber", raw: shownPolicyNumber ?? "" },
        ...(insuredSubject.field.value !== null
            ? [{ label: insuredSubject.label, value: insuredSubject.field.readable ? insuredSubject.field.value : unreadable, key: "policy.insuredSubject", raw: insuredSubject.field.value ?? "" }]
            : []),
        // Contractual dates, Athens-pinned like every customer render.
        { label: pd.starts, value: policy.startDate ? formatDate(policy.startDate, language) : unreadable, key: "policy.startDate", raw: policy.startDate ? new Date(policy.startDate).toISOString().slice(0, 10) : "" },
        { label: pd.ends, value: lifecycle.endDate ? formatDate(lifecycle.endDate, language) : unreadable, key: "policy.expiryDate", raw: lifecycle.endDate ? new Date(lifecycle.endDate).toISOString().slice(0, 10) : "" },
        {
            label: pd.annualPremium,
            value: hasPremium ? Number(premiumNumber).toLocaleString(locale, { style: "currency", currency: policy.premiumCurrency || "EUR" }) : unreadable,
            key: "policy.premiumAmount",
            raw: hasPremium ? `${premiumNumber} ${policy.premiumCurrency || "EUR"}` : "",
        },
    ]
    const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-caption font-semibold"

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <nav aria-label={pd.breadcrumbLabel} className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <Link href="/customers" className="inline-flex min-h-11 items-center hover:text-foreground hover:underline">{pd.breadcrumbCustomers}</Link>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <Link href={`/customers/${customerId}`} className="inline-flex min-h-11 items-center hover:text-foreground hover:underline">{customerName}</Link>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span aria-current="page" className="font-medium text-foreground">{shownPolicyNumber ?? branch.label[language]}</span>
                </nav>

                {/* The policy as a card head: what it is, its state, what the advisor can do. */}
                <section className="pw-card pw-pad">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                            <h1 className="text-h3 font-semibold tracking-tight text-foreground" data-fact="policy.insurerName" data-fact-value={insurerDisplay}>{insurerDisplay}</h1>
                            <p className="mt-1 text-sm text-muted-foreground">{branch.label[language]}</p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <span className={`${pill} ${statusColor.bg} ${statusColor.text}`} data-fact="policy.status" data-fact-value={statusLabel}>{statusLabel}</span>
                                {lifecycle.daysUntilExpiry !== null && lifecycle.daysUntilExpiry >= 0 && lifecycle.daysUntilExpiry <= 30 && (
                                    <span className="text-caption font-semibold text-status-warning">
                                        {lifecycle.daysUntilExpiry === 0
                                            ? pd.expiresToday
                                            : lifecycle.daysUntilExpiry === 1
                                              ? pd.expiresTomorrow
                                              : pd.expiresInDays.replace("{count}", String(lifecycle.daysUntilExpiry))}
                                    </span>
                                )}
                                {isManagedByViewer && <span className={`${pill} bg-muted text-foreground`}>{pd.managedByYou}</span>}
                            </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                            {showReviewLink && (
                                <Link href={`/wallet/${policyId}/review?returnTo=${returnHere}`} className="pw-primary-button">{pd.reviewExtraction}</Link>
                            )}
                            {access.canWrite && (
                                <Link href={editHref} className={showReviewLink ? "pw-soft-button" : "pw-primary-button"}>{pd.edit}</Link>
                            )}
                        </div>
                    </div>
                    <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-border pt-4 sm:grid-cols-3 lg:grid-cols-5">
                        {facts.map((fact) => (
                            <div key={fact.key} className="min-w-0">
                                <dt className="text-caption text-muted-foreground">{fact.label}</dt>
                                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground [overflow-wrap:anywhere]" data-fact={fact.key} data-fact-value={fact.raw}>{fact.value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
                    <div className="min-w-0 space-y-4 lg:col-span-2">
                        <section className="pw-card pw-pad">
                            <CardHead icon={FileText} title={pd.summary} />
                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                {summary.state === "ok" ? summary.text : summary.state === "language_mismatch" ? pd.summaryOtherLanguage : pd.noSummary}
                            </p>
                        </section>

                    {/* Gap Analysis */}
                    <section id="gap-analysis" aria-label={t.analysis.report.summaryFoundPrefix}>
                    {policy.gapInstances.length > 0 && (
                        <p className="mb-3 text-sm font-semibold text-foreground">
                            {/* One sentence, one door; the under-review figure is the keyed part
                                (the customer's band keys the same span). The overall total
                                carries no key on either side — a key coined here would be one-sided. */}
                            <a href="#gap-analysis" className="hover:underline">
                                {reportedCount > 0 && <>{t.analysis.report.summaryFoundPrefix} {reportedCount} {reportedCount === 1 ? t.analysis.report.summaryFoundOne : t.analysis.report.summaryFoundMany}</>}
                                {underReviewCount > 0 && (
                                    <span className="font-medium text-muted-foreground" data-count="gap.underReviewCount">
                                        {reportedCount > 0 && " · "}
                                        {t.analysis.report.summaryUnderReview.replace("{count}", String(underReviewCount))}
                                    </span>
                                )}
                            </a>
                        </p>
                    )}
                    <AnalysisCard
                        analysisAction={access.canAnalyze ? "run" : "readOnly"}
                        policyId={policyId}
                        gaps={titledFindings as any}
                        audience="agent"
                        canHideGaps={access.canWrite}
                        findingsProvenance={findingsProvenance}
                        composition={composition}
                        recordStatus={recordStatus}
                        canRequestOwnerConsent
                        // Evidence ladder: only an advisor with write access may
                        // confirm an AI-probable gap (probable → confirmed).
                        canConfirmGaps={isAgentRole(dbUser.roles) && access.canWrite}
                        // B6: an English-reading advisor is told when the run kept the owner's Greek.
                        englishTranslation={(policy.acordData as any)?.analysis?.pipeline?.englishTranslation ?? null}
                    />
                    </section>

            {process.env.AGENT_REVIEW_WORKSPACE === '1' && isAgentRole(dbUser.roles) && access.hasAgentRelationship && <ReviewWorkspace policyId={policyId} reviewHref={`/wallet/${policyId}/review?returnTo=${returnHere}`} />}

                    <CollaborationTimeline
                        policyId={policyId}
                        relationshipId={relationship?.id || null}
                        viewerRole="agent"
                    />

                    </div>

                    <aside className="min-w-0 space-y-4">
                        <section id="documents" className="pw-card pw-pad scroll-mt-20">
                            <div className="flex items-center justify-between gap-3">
                                <h2 className="text-base font-semibold text-foreground">{pd.documents}</h2>
                                {/* The same count the customer's documents heading carries (A-14). */}
                                <a href="#documents" data-count="document.count" className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-end text-sm tabular-nums text-muted-foreground hover:underline">
                                    {policy.documents.length}
                                </a>
                            </div>
                            {policy.documents.length === 0 ? (
                                <p className="mt-3 text-sm text-muted-foreground">{pd.noFiles}</p>
                            ) : (
                                <ul className="mt-3 space-y-2">
                                    {policy.documents.map((doc) => (
                                        <li key={doc.id}>
                                            <a href={`/api/v1/policies/${policy.id}/documents/${doc.id}`} target="_blank" rel="noreferrer" className="pw-subcard flex min-h-11 items-center gap-3 p-3 transition-colors hover:bg-muted">
                                                <span className="pw-card-chip" aria-hidden="true"><FileText className="h-4 w-4" strokeWidth={1.75} /></span>
                                                <span className="min-w-0">
                                                    <span className="block text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{documentDisplayLabel({ documentKind: doc.documentKind, lineOfBusiness: policy.lineOfBusiness, policyNumber: policy.policyNumber }, language)}</span>
                                                    <span className="block text-caption text-muted-foreground">{formatDate(doc.uploadedAt, language)}</span>
                                                </span>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        {(covered.length > 0 || outside.length > 0) && (
                            <section className="pw-card pw-pad">
                                <CardHead icon={Shield} title={pd.structuredCoverages} meta={covered.length > 0 ? <span className="tabular-nums">{covered.length}</span> : undefined} />
                                <p className="mt-2 text-caption text-muted-foreground">
                                    {pd.verificationOverviewDesc}
                                    {policy.lastAnalyzedAt && ` ${pd.lastCheck}: ${formatDateTime(policy.lastAnalyzedAt, language)}`}
                                </p>
                                <ul className="mt-3 divide-y divide-border">
                                    {covered.map((term, index) => {
                                        const amounts = summarize(term)
                                        return (
                                            <li key={`${term.name}-${index}`} className="py-2.5 text-sm">
                                                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                                                    <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{term.name}</span>
                                                    {amounts.limit && <span className="tabular-nums text-foreground">{amounts.limit}</span>}
                                                </span>
                                                {amounts.deductible && <span className="block text-caption text-muted-foreground">{pd.deductible}: {amounts.deductible}</span>}
                                            </li>
                                        )
                                    })}
                                </ul>
                                {outside.length > 0 && (
                                    <div className="mt-3 border-t border-border pt-3">
                                        <h3 className="text-caption font-semibold text-foreground">{pd.outsideCover}</h3>
                                        <ul className="mt-1 space-y-1 text-caption text-muted-foreground">
                                            {outside.map((term, index) => (
                                                <li key={`${term.name}-${index}`}>
                                                    {term.name} · {term.status === "excluded" ? t.coverageDetails.coverageStatusExcluded : t.coverageDetails.coverageStatusOptionalNotTaken}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </section>
                        )}
                    </aside>
                </div>
            </div>
        </div>
    )
}
