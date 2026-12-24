import { createElement } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, CircleAlert, ClipboardList, FileText, Gift, MessageCircle, Users } from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { getTranslations } from "@/lib/i18n"
import { getBranch, getBranchFamily, normalizeBranch } from "@/lib/insurance/taxonomy"
import { getBranchIcon } from "@/lib/insurance/branch-icons"
import { getBranchContent } from "@/lib/insurance/content"
import { policiesInBranch } from "@/lib/insurance/branch-page"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { policyTitle } from "@/lib/wallet/policy-title"
import { extractPolicySections, pickLang } from "@/lib/wallet/policy-detail"
import { displayInsurerName, displayPolicyNumber, policyAssetIdentifier, warnOnHomoglyphNearMisses } from "@/lib/wallet/policy-identity"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { RecommendationCards } from "@/components/coverage/RecommendationCards"
import { BranchEmptyState } from "@/components/branches/BranchEmptyState"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { StatusPill } from "@/components/ui/StatusPill"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { formatDate } from "@/lib/i18n/format"
import { getPolicyStatusView, isInForceKey } from "@/lib/wallet/policy-status-view"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

/** The window in which a policy row says how many days are left. */
const RENEWAL_WINDOW_DAYS = 90

/** Past this many the later ones reword the first. */
const MAX_QUESTIONS = 6

const ROW = "group -mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"

function SectionCard({ icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
    return (
        <section className="pw-card pw-pad">
            <CardHead icon={icon} title={title} />
            <div className="mt-3">{children}</div>
        </section>
    )
}

/** Reference reading, folded: the person came for their own policies. */
function LearnRow({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <details className="group/learn">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                {title}
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/learn:rotate-180" aria-hidden />
            </summary>
            <div className="pb-4">{children}</div>
        </details>
    )
}

function BulletList({ items }: { items: string[] }) {
    return (
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground marker:text-primary dark:marker:text-mint">
            {items.map((item, index) => <li key={index}>{item}</li>)}
        </ul>
    )
}

/**
 * One line of business, in full — extracted verbatim from the legacy
 * /branches/[branch] page (V2-P2-01); since V2-P2-03 removed that route,
 * /protection/[branch] (the §4.2 home) is its only mount.
 */
export async function BranchDetail({ branchParam }: { branchParam: string }) {
    const branch = getBranch(branchParam)
    if (!branch) notFound()

    const { dbUser } = await getAuthenticatedUser()
    const lang: 'el' | 'en' = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(lang)
    const content = getBranchContent(branch.id)
    const policyTypeLabels = t.policyTypes as Record<string, string>
    const branchTitle = policyTypeLabels[branch.id] || branch.label[lang]

    const [allPolicies, relationship, entitlements] = await Promise.all([
        db.policy.findMany({
            // status ≠ deleted: a soft-deleted row neither renders nor counts
            // (same predicate as the wallet and the dashboard).
            where: { ownerUserId: dbUser.id, status: { not: "deleted" } },
            orderBy: { endDate: "asc" },
        }),
        db.customerRelationship.findFirst({
            where: { policyholderUserId: dbUser.id, status: "active" },
            include: { agent: { select: { name: true } } },
        }),
        resolveUserEntitlements(dbUser.id),
    ])

    // Cover in force first, soonest to end first inside each half. Ordered by end
    // date alone, a policy that lapsed last year opened the list, and the
    // suggested questions below were asked about it.
    const rows = policiesInBranch(allPolicies, branch.id)
        .map((policy) => ({ policy, view: getPolicyStatusView(policy, t) }))
        .sort((a, b) => Number(isInForceKey(b.view.key)) - Number(isInForceKey(a.view.key)))
    const branchPolicies = rows.map((row) => row.policy)
    const firstPolicyId = branchPolicies[0]?.id ?? null
    const tier = entitlements.tier

    // A branch page concentrates same-line policies, which is exactly where a
    // Greek-plate/Latin-plate homoglyph pair («ΙΚΖ-4821» vs «IKZ-4821») is most
    // confusable. Logged, never resolved — see warnOnHomoglyphNearMisses.
    warnOnHomoglyphNearMisses(
        branchPolicies.map((policy) => policyAssetIdentifier(policy)),
        `/branches/${branch.id}`
    )

    // Persisted gap-engine output, branch-filtered. Read-only — the engine
    // is never re-run from a page render (coverage-insights lesson).
    let recommendations: any[] = []
    try {
        // Enriched, not raw — see the note in the wallet policy page.
        const { getEnrichedRecommendations } = await import("@/lib/services/gap-engine")
        const all = await getEnrichedRecommendations(dbUser.id)
        const family = new Set(getBranchFamily(branch.id))
        recommendations = all
            .filter((rec) => family.has(normalizeBranch(rec.lineOfBusiness).id))
            .map((rec) => ({ ...rec, createdAt: rec.createdAt.toISOString() }))
    } catch (error) {
        console.error("Failed to load branch recommendations:", error)
    }
    const detectedRuleIds = new Set(recommendations.map((rec) => rec.ruleId).filter(Boolean) as string[])

    const perkRows = branchPolicies.flatMap((policy) =>
        extractPolicySections(policy.acordData).perks.map((perk) => ({
            perk,
            policyId: policy.id,
            insurerName: displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName),
        }))
    )

    const questionHref = (question: { el: string; en: string }) =>
        firstPolicyId ? `/wallet/${firstPolicyId}?q=${encodeURIComponent(question[lang])}#policy-qa` : "/wallet/add"

    // «Δείτε αν έχετε οδική βοήθεια» and «Έχω οδική βοήθεια;» open the same question
    // about the same policy, so every askAi action joins the questions and is shown
    // once. An askAgent action is the advisor card. `task` actions are policy-scoped
    // and carry `href: null`: this listing has no single policy to bind them to.
    const questions = [
        ...content.suggestedQuestions,
        ...content.recommendedActions.flatMap((action) => (action.ctaType === "askAi" && action.question ? [action.question] : [])),
    ].filter((question, index, all) => all.findIndex((other) => other.el === question.el) === index).slice(0, MAX_QUESTIONS)
    const actions = content.recommendedActions.filter(
        (action) => action.href && action.ctaType !== "askAi" && action.ctaType !== "askAgent"
    )

    const validity = (view: (typeof rows)[number]["view"], startDate: Date | null) => {
        if (!view.endDate) return null
        const date = formatDate(view.endDate, lang)
        if (view.key === "cancelled") return null
        if (view.key === "expired") return t.incident.endedOn.replace("{date}", date)
        if (view.key === "upcoming" && startDate) {
            return t.wallet.policyCard.validFrom.replace("{start}", formatDate(startDate, lang)).replace("{date}", date)
        }
        return t.wallet.policyCard.validUntil.replace("{date}", date)
    }
    const daysLeft = (days: number) =>
        days === 0 ? t.branches.expiresToday : days === 1 ? t.branches.expiresInOneDay : t.branches.expiresInDays.replace("{days}", String(days))

    return (
        <WorkspacePage
            measure="wide"
            back={
                <Link href="/protection" className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint">
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    {t.protection.title}
                </Link>
            }
            title={
                <span className="flex items-center gap-3">
                    {createElement(getBranchIcon(branch.id), { className: "h-6 w-6 shrink-0 text-primary dark:text-mint", "aria-hidden": true })}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{branchTitle}</span>
                </span>
            }
            // The FULL tagline: the /protection card clamps it to two lines and links
            // here, so this is the only place it can be read whole (ledger B-03).
            lead={content.tagline[lang]}
        >
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
                <div className="min-w-0 space-y-4">
                    {rows.length === 0 ? (
                        <BranchEmptyState
                            branchId={branch.id}
                            headline={content.emptyState.headline[lang]}
                            description={content.emptyState.description[lang]}
                            ctaLabel={content.emptyState.ctaLabel[lang]}
                        />
                    ) : (
                        <SectionCard icon={FileText} title={t.branches.policiesInBranch}>
                            <ul className="divide-y divide-border">
                                {rows.map(({ policy, view }) => {
                                    // Every row here shares the branch, so a row is named after
                                    // the car, the home or the pet; the insurer names it only
                                    // when the policy insures no such thing.
                                    const named = policyTitle(policy, lang)
                                    const insurer = displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName)
                                    const thing = named.title === normalizeBranch(policy.lineOfBusiness).label[lang]
                                        ? named.mark
                                        : [named.title, named.mark].filter(Boolean).join(" · ")
                                    const name = thing || insurer || t.wallet.policyCard.unknownInsurer
                                    const number = displayPolicyNumber(policy.policyNumber)
                                    const days = view.daysUntilExpiry
                                    const closing = isInForceKey(view.key) && days !== null && days >= 0 && days <= RENEWAL_WINDOW_DAYS
                                    const period = validity(view, policy.startDate)
                                    return (
                                        <li key={policy.id}>
                                            <Link href={closing ? `/wallet/${policy.id}#dates` : `/wallet/${policy.id}`} className={ROW}>
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                        <span className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                                                            {name}
                                                        </span>
                                                        <StatusPill tone={view.tone} label={view.label} icon={false} />
                                                    </span>
                                                    <span className="mt-0.5 block text-caption text-muted-foreground [overflow-wrap:anywhere]">
                                                        {[name === insurer ? null : insurer, number, period].filter(Boolean).join(" · ")}
                                                    </span>
                                                    {closing && (
                                                        <span className="mt-0.5 block text-caption font-semibold text-foreground" data-fact="policy.daysRemaining" data-fact-subject={policy.id}>
                                                            {daysLeft(days)}
                                                        </span>
                                                    )}
                                                </span>
                                                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                            </Link>
                                        </li>
                                    )
                                })}
                            </ul>
                        </SectionCard>
                    )}

                    {recommendations.length > 0 && (
                        <SectionCard icon={CircleAlert} title={t.branches.detectedGaps}>
                            <RecommendationCards
                                recommendations={recommendations}
                                // A branch-filtered SUBSET — not recommendation.openCount.
                                // Its own subject-scoped key keeps «2 προτάσεις» here
                                // from reading as the full set disagreeing with the
                                // dashboard's «9».
                                countKey="branch.recommendationCount"
                                countSubject={branch.id}
                                language={lang}
                                tier={tier}
                            />
                        </SectionCard>
                    )}

                    {firstPolicyId && questions.length > 0 && (
                        <SectionCard icon={MessageCircle} title={t.branches.suggestedQuestions}>
                            <ul className="grid gap-x-6 sm:grid-cols-2">
                                {questions.map((question) => (
                                    <li key={question.el} className="border-b border-border last:border-b-0">
                                        <Link href={questionHref(question)} className={ROW}>
                                            <span className="min-w-0 flex-1 text-sm text-foreground">{question[lang]}</span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </SectionCard>
                    )}

                    <SectionCard icon={BookOpen} title={t.branches.learnTitle}>
                        <p className="text-sm leading-relaxed text-muted-foreground">{content.shortDescription[lang]}</p>
                        <div className="mt-2 divide-y divide-border">
                            <LearnRow title={t.branches.whyItMatters}>
                                <BulletList items={content.whyItMatters.map((item) => item[lang])} />
                            </LearnRow>
                            <LearnRow title={t.branches.commonGaps}>
                                <ul className="space-y-3">
                                    {content.commonGaps.map((gap) => (
                                        <li key={gap.id}>
                                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
                                                {gap.title[lang]}
                                                {gap.relatedRuleId && detectedRuleIds.has(gap.relatedRuleId) && (
                                                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-caption text-amber-700 dark:bg-amber-900/25 dark:text-amber-300">
                                                        {t.branches.detectedInPortfolio}
                                                    </span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{gap.description[lang]}</p>
                                        </li>
                                    ))}
                                </ul>
                            </LearnRow>
                            <LearnRow title={t.branches.howToUseBetter}>
                                <BulletList items={content.howToUseBetter.map((item) => item[lang])} />
                            </LearnRow>
                            <LearnRow title={t.branches.whatWeAnalyze}>
                                <BulletList items={content.whatWeAnalyze.map((item) => item[lang])} />
                            </LearnRow>
                        </div>
                    </SectionCard>
                </div>

                <div className="min-w-0 space-y-4">
                    {perkRows.length > 0 && (
                        <SectionCard icon={Gift} title={t.branches.perksTitle}>
                            <ul className="divide-y divide-border">
                                {perkRows.slice(0, 6).map(({ perk, policyId, insurerName }, index) => (
                                    <li key={`${policyId}-${index}`}>
                                        <Link href={`/wallet/${policyId}#coverage`} className={ROW}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-sm font-semibold text-foreground">{pickLang(perk.name, lang)}</span>
                                                <span className="mt-0.5 line-clamp-2 text-caption text-muted-foreground">
                                                    {[insurerName, pickLang(perk.description, lang)].filter(Boolean).join(" · ")}
                                                </span>
                                            </span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </SectionCard>
                    )}

                    {actions.length > 0 && (
                        <SectionCard icon={ClipboardList} title={t.branches.nextSteps}>
                            <ul className="divide-y divide-border">
                                {actions.map((action) => (
                                    <li key={action.id}>
                                        <Link href={action.href as string} className={ROW}>
                                            <span className="min-w-0 flex-1 text-sm text-foreground">{action.label[lang]}</span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </SectionCard>
                    )}

                    <SectionCard icon={Users} title={t.branches.askAgent}>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                            {relationship?.agent?.name
                                ? t.branches.agentConnectedHint.replace("{name}", relationship.agent.name)
                                : t.branches.agentDisconnectedHint}
                        </p>
                        <Link href="/agent" className="pw-soft-button mt-3">
                            {relationship?.agent?.name ? t.branches.askAgent : t.branches.connectAgent}
                        </Link>
                    </SectionCard>
                </div>
            </div>
        </WorkspacePage>
    )
}
