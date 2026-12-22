import Link from "next/link"
import type { ReactNode } from "react"
import { ActionLink, RecommendationSurface } from "./RecommendationAnalytics"
import { ArrowRight, ShieldCheck, TriangleAlert } from "lucide-react"

import type { Language } from "@/lib/i18n"
import { CardHead } from "./CardHead"
import { isShownInGreek, ShownInGreekNote } from "@/components/ui/ShownInGreekNote"

export interface AttentionItem {
    id: string
    /** The rule or catalogue risk behind the finding — `recommendation_viewed` is keyed on it. */
    ruleId: string
    /** Attention area id (lib/protection/domains.ts) resolved by the server from the risk or the line. */
    area?: string
    /** The risk, in one line. Localised by the server. */
    title: string
    /** Why it matters to THIS customer; null when no assessment backs it. */
    reason: string | null
    /**
     * Registered count key when the reason's LEADING numeral is a known
     * quantity (lib/instrumentation/reason-count-keys.ts) — undefined renders
     * no attribute, the honest state for prose we cannot vouch for.
     */
    reasonCountKey?: string
    urgency: "critical" | "high" | "medium" | "low"
    urgencyLabel: string
    /** How soon — resolved from the timing verdict; null for `no_deadline`. */
    timingLabel: string | null
    /**
     * F5: the law and article behind a classified requirement, localised by the
     * server; null (or absent) for a recommendation whose requirement is under
     * review or that is not gap-derived. A classified requirement never renders
     * without it.
     */
    citation?: string | null
}


/**
 * "What needs my attention" — the top findings, each framed as
 * risk → why it matters → next step.
 *
 * Advice surface: always carries the priority honesty note and the AI
 * disclaimer.
 *
 * THE EMPTY STATE IS EARNED, AND SCOPED. It rendered a shield and «Τίποτα δεν
 * χρειάζεται την προσοχή σας αυτή τη στιγμή» over an empty wallet and over
 * policies nothing had ever assessed — directly under the tally saying
 * «Δεν έχουμε ελέγξει ακόμη κανένα ασφαλιστήριο» (journeys audit 2026-11-25,
 * A6). Absence of a finding is not evidence of no problem, so:
 *   - `policyCount === 0` → the card does not render at all;
 *   - `assessedCount` absent or 0 → no all-clear; the tally's honest line is
 *     the only thing said about findings;
 *   - `assessedCount > 0` → the all-clear names its denominator
 *     («Στα {assessed} ασφαλιστήρια που ελέγξαμε…»).
 * Guarded by tests/unit/all-clear-honesty.test.ts (the attention-list arm).
 *
 * Direction A: the card takes the reference's "score" slot, so the severity
 * tally (CoverageGapsWidget, embedded) renders between the head and the
 * rows — a segmented bar of COUNTS, never a score. Every string arrives
 * pre-resolved; `language` is read only to say so when a reason's stored text
 * is Greek on an English page.
 */
export function AttentionList({
    items,
    totalCount,
    tally,
    lead = null,
    cta = null,
    language,
    labels,
    headingAs = "h2",
    assessedCount,
    openFindingCount,
    policyCount,
}: {
    /**
     * Policies the gap check actually assessed (analysed, in an authored
     * branch — `derivePortfolioCounts().assessed`). The empty state's
     * all-clear renders only over a non-zero count and names it; absent means
     * unknown, and unknown earns no all-clear.
     */
    assessedCount?: number
    /**
     * Live findings on record, whatever their provenance — those still under
     * review included. `items` are RECOMMENDATIONS, a different list: a wallet
     * with an open finding and no recommendation printed «δεν βρήκαμε κάτι
     * ανοιχτό» directly under the tally counting that finding. Absent means
     * unknown, and unknown earns no all-clear.
     */
    openFindingCount?: number
    /** Policies held. Zero hides the card: there is nothing to pay attention to, and nothing was looked at. */
    policyCount?: number
    /** "p" inside a marketing sample: keeps app h2s out of the public outline (SEO review 2026-10 S4). */
    headingAs?: "h2" | "p"
    /**
     * One sentence over the tally when classified findings exist — awareness
     * before the numbers («εντοπίσαμε σημεία που αξίζει να εξετάσετε»), never
     * a severity word and never a count of its own (the tally owns those).
     */
    lead?: string | null
    /**
     * The card's one action, rendered at the bottom («Δείτε τα κενά μου»).
     * When present the head's «Όλες» stands down: one section, one door.
     */
    cta?: { label: string; href: string } | null
    items: AttentionItem[]
    /**
     * The full open-finding set behind the truncated `items`. «Όλες» renders
     * only when this exceeds what is on screen: a view-all over a list that
     * already shows everything is not a continuation of anything — it is the
     * hero's «Δείτε την κάλυψή σας» offered a second time in different words,
     * which is exactly the duplicate-action defect (§11 metric 7) this page
     * measured live: four bare `/protection` offers in one page's content.
     */
    totalCount: number
    /** The severity tally, rendered inside this card (CoverageGapsWidget embedded). */
    tally?: ReactNode
    language: Language
    labels: {
        kicker: string
        viewAll: string
        /** «Στα {assessed} ασφαλιστήρια που ελέγξαμε…» — `{assessed}` is filled with `assessedCount`. */
        emptyTitle: string
        /** The singular of `emptyTitle`, for `assessedCount === 1`. Falls back to `emptyTitle`. */
        emptyTitleOne?: string
        emptyBody: string
        priorityNote: string
    }
}) {
    if (policyCount === 0) return null
    const assessed = typeof assessedCount === "number" && assessedCount > 0 ? assessedCount : 0
    const allClear = assessed > 0 && openFindingCount === 0
    const emptyTitle =
        assessed === 1 && labels.emptyTitleOne
            ? labels.emptyTitleOne
            : labels.emptyTitle.replace("{assessed}", String(assessed))
    return (
        <section className="pw-card pw-pad" aria-labelledby="attention-heading">
            <CardHead
                as={headingAs}
                icon={TriangleAlert}
                title={labels.kicker}
                id="attention-heading"
                meta={
                    !cta && totalCount > items.length ? (
                        <Link href="/protection" className="pw-soft-button !px-3.5 !text-caption">
                            {labels.viewAll}
                            <ArrowRight className="h-3 w-3" aria-hidden />
                        </Link>
                    ) : undefined
                }
            />
            {lead && <p className="mt-4 text-sm leading-relaxed text-foreground">{lead}</p>}
            {tally && <div className={lead ? "mt-3" : "mt-4"}>{tally}</div>}
            <div className="mt-4">
                {items.length === 0 ? (
                    // Nothing assessed, or something found → nothing to reassure
                    // about: the tally above already says which.
                    allClear ? (
                        <div className="pw-subcard flex items-start gap-3 p-3.5" data-attention-empty="assessed">
                            <span className="pw-card-chip">
                                <ShieldCheck className="h-4 w-4" aria-hidden />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-foreground">{emptyTitle}</p>
                                <p className="mt-0.5 text-xs text-muted-foreground">{labels.emptyBody}</p>
                            </div>
                        </div>
                    ) : null
                ) : (
                    <RecommendationSurface items={items.map((item) => ({ ruleId: item.ruleId, area: item.area }))}>
                    <ul className="space-y-2">
                        {items.map((item) => (
                            <li key={item.id}>
                                <ActionLink
                                    kind="review_finding"
                                    area={item.area}
                                    href={`/recommendations#recommendation-${item.id}`}
                                    className="pw-subcard flex items-start gap-3 p-3.5 transition-colors"
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                                            {item.title}
                                        </span>
                                        {item.reason && (
                                            <span
                                                data-count={item.reasonCountKey}
                                                className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted-foreground"
                                            >
                                                {item.reason}
                                            </span>
                                        )}
                                        {isShownInGreek(language, item.reason) && <ShownInGreekNote language={language} />}
                                        {item.citation && (
                                            <span data-fact="gap.citation" className="mt-0.5 block text-caption leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                                                {item.citation}
                                            </span>
                                        )}
                                        <span className="mt-2 flex flex-wrap items-center gap-1.5">
                                            {item.timingLabel && (
                                                <span className="inline-flex items-center rounded-full bg-status-warning-tint px-2 py-0.5 text-caption font-semibold text-status-warning">
                                                    {item.timingLabel}
                                                </span>
                                            )}
                                        </span>
                                    </span>
                                    <ArrowRight className="mt-1 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden />
                                </ActionLink>
                            </li>
                        ))}
                    </ul>
                    </RecommendationSurface>
                )}
                {items.length > 0 && (
                    // The qualifier that stops a priority badge reading as a risk
                    // verdict — functional copy, so caption is its floor.
                    <p className="mt-3 text-caption leading-snug text-muted-foreground">{labels.priorityNote}</p>
                )}
                {cta && (
                    <Link href={cta.href} data-action="review_gaps" className="pw-soft-button mt-4 !px-4">
                        {cta.label}
                        <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                )}
                {/* NO SECOND DISCLAIMER. ProtectionStatusHero renders the same
                    paragraph immediately above this card, and the measurement
                    counted it as one duplicate block on every capture with
                    policies. Repeating a caveat does not strengthen it; it makes
                    the page read as boilerplate and pushes the actual findings
                    further down. */}
            </div>
        </section>
    )
}
