"use client"

import type { Policy } from './types'
import { useLanguage } from '@/contexts/LanguageContext'
import { resolvePolicyLifecycle, type PolicyLifecycle } from '@/lib/policy-status'
import { formatDate } from '@/lib/i18n/format'
import { getPolicyStatusView, TONE_CHIP } from '@/lib/wallet/policy-status-view'
import { termPremiumDisplay } from '@/lib/wallet/policy-facts'
import { quickFacts } from '@/lib/wallet/quick-facts'
import { displayInsurerName, isPlaceholderInsurerName, policyAssetIdentifier, policyRowIdentity } from '@/lib/wallet/policy-identity'
import { StatusPill } from '@/components/ui/StatusPill'
import { BadgeCheck, Sparkles, LockKeyhole, Search, FileText, Share2, Trash2 } from 'lucide-react'
import { normalizeBranch } from '@/lib/insurance/taxonomy'
import { getBranchIcon } from '@/lib/insurance/branch-icons'
import { Skeleton } from '@/components/ui/skeleton'

// ── Props ────────────────────────────────────────────────────────────────────

interface PolicyCardProps {
    policy: Policy
    onView?: () => void
    onShare?: () => void
    onViewDocuments?: () => void
    onRunAnalysis?: () => void
    onDelete?: () => void
    onViewHistory?: () => void
    id?: string
}

// ── Helpers ──────────────────────────────────────────────────────────────────


function formatRelativeExpiry(lifecycle: PolicyLifecycle, locale: 'el' | 'en'): string {
    const { endDate, daysUntilExpiry: days } = lifecycle
    if (!endDate || days === null) return ''
    const el = locale === 'el'
    // Athens-pinned like the day count beside it: a raw UTC date rendered the
    // previous day for a policy ending at Athens midnight, disagreeing with the
    // Athens-computed `days`.
    const dateDisplay = formatDate(endDate, locale)
    if (days < 0) return el ? `Έληξε στις ${dateDisplay}` : `Expired on ${dateDisplay}`
    // Singular/today: «σε 0 ημέρες» / «σε 1 ημέρες» were grammatically broken.
    if (days === 0) return el ? 'σήμερα' : 'today'
    if (days === 1) return el ? 'σε 1 ημέρα' : 'in 1 day'
    if (days <= 60) return el ? `σε ${days} ημέρες` : `in ${days} days`
    return dateDisplay
}

// ── Component ────────────────────────────────────────────────────────────────

/** One touch-target-sized icon action in the card footer. */
function CardAction({
    icon: Icon,
    label,
    onClick,
    destructive = false,
}: {
    icon: React.ComponentType<{ className?: string }>
    label: string
    onClick: () => void
    destructive?: boolean
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            // h-11 w-11 = 44x44, the tap-target floor. This was h-9 w-9 and
            // measured 36x44 on /wallet — height borrowed from a stretching
            // parent, width 8px short — three times per card, 87 offenders
            // across a 29-policy wallet at 320/390/430. One primitive, not 87
            // defects. The icon inside stays h-4 w-4; only the hit area grows.
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${destructive
                ? 'text-status-danger hover:bg-status-danger-tint'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
        >
            <Icon className="h-4 w-4" />
        </button>
    )
}

export function PolicyCard({ policy, onView, onShare, onViewDocuments, onRunAnalysis, onDelete, id }: PolicyCardProps) {
    const { t, language } = useLanguage()
    const locale = language as 'el' | 'en'

    const isAnalyzing = policy.status === 'analyzing'
    const isPendingInsurer = isPlaceholderInsurerName(policy.insurerName)
    // Branch label + icon from the canonical taxonomy — the old local map knew only
    // five branches, so pet/legal/cyber policies fell back to a generic page icon.
    // Held on an object: `const Icon = getBranchIcon(...)` reads as creating a
    // component during render to react-hooks/static-components.
    const branch = normalizeBranch(policy.lineOfBusiness)
    const glyph = { Icon: getBranchIcon(branch.id) }
    const localizedLob = branch.label[locale]
    // «Αυτοκίνητο · ΙΖΤ-1234» — the asset identifier (plate / address / pet's
    // name), through the ONE module that knows which field identifies which
    // line and when it is safe to render (P5-wallet-01). Six near-identical
    // rows were measured indistinguishable without it. `lobLine` stays a
    // single composed string for the ACCESSIBLE name (one run of text for a
    // screen reader); the VISIBLE render marks the identifier with the same
    // asset.identifier fact key the renewal timeline carries — an inline span
    // keeps the text run continuous while making the plate measurable instead
    // of a count-shaped numeral the consistency scan cannot vouch for.
    // A missing/unreadable identifier renders nothing — the row stands alone
    // rather than borrowing a name.
    // EVERY line gets something, not just the ones insuring a thing.
    // `policyAssetIdentifier` answers for motor/home/pet/vessel/travel
    // and null for the rest, so two health policies at one insurer
    // rendered identically. `policyRowIdentity` falls through to the
    // insured person, then the policy number.
    const assetLabel = policyRowIdentity(policy).value
    const lobLine = assetLabel ? `${localizedLob} · ${assetLabel}` : localizedLob
    const displayInsurer = displayInsurerName(policy.insurerName, localizedLob)
    // Lifecycle from the real (extracted) end date — the stored status string
    // is never recomputed as time passes, so it cannot be trusted for expiry.
    const lifecycle = resolvePolicyLifecycle(policy)
    const view = getPolicyStatusView(policy, t)
    const expiryInline = isAnalyzing || view.key === 'upcoming' ? '' : formatRelativeExpiry(lifecycle, locale)
    // Spec v2 §6: the branch's glanceable facts (hospital class, green card,
    // ENFIA, fund value, microchip…) from the ONE resolver that knows which
    // extracted field answers «am I covered?» and when it is safe to show.
    const termPrice = isAnalyzing ? null : termPremiumDisplay(policy, locale)
    const facts = isAnalyzing ? [] : quickFacts(policy, t, locale)

    // The card used to be ONE <button> that accepted onShare/onViewDocuments/
    // onRunAnalysis/onDelete as props and silently ignored all four. Those actions
    // existed only in PolicyTable's context menu — which is desktop-only — so in
    // the card presentation (the entire mobile experience) a policy could not be
    // shared, analyzed or deleted at all. The card is now a container: the content
    // stays one big "view" target, and the actions sit beside it as real buttons
    // (they cannot nest inside the view button — interactive elements can't nest).
    const showAnalysis = onRunAnalysis && policy.analysisAction !== "document" && policy.analysisAction !== "readOnly"
    const analysisPlan = typeof policy.analysisAction === "object" ? policy.analysisAction.plan : null
    const hasActions = Boolean(showAnalysis || onViewDocuments || (policy.ownerActions !== false && (onShare || onDelete)))

    return (
        // data-testid is the stable hook the UX-audit suite selects on; without
        // it those checks could not find a card at all and reported the wallet
        // as missing features it has rendered all along.
        <div data-testid="policy-card" className="group pw-card pw-pad-tight transition-all">
            <button
                type="button"
                id={id}
                onClick={onView}
                className="w-full text-left transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-lg"
                aria-label={`${displayInsurer} — ${lobLine}`}
            >
                <div className="flex items-center gap-3">
                {/* LOB icon — status-semantic chip from the shared status pipeline */}
                <div className="pw-card-chip" aria-hidden="true">
                    {isAnalyzing ? (
                        <Sparkles className="h-4 w-4 animate-pulse" />
                    ) : (
                        <glyph.Icon className="h-4 w-4" strokeWidth={1.75} />
                    )}
                </div>

                {/* Content */}
                <div className="min-w-0 flex-1">
                    {/* Row 1: insurer name + status badge */}
                    <div className="mb-0.5 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-body-sm font-semibold text-foreground" data-fact="policy.insurer" data-fact-subject={policy.id} data-fact-value={displayInsurer}>
                                {displayInsurer}
                            </span>
                            {policy.verified && !isAnalyzing && (
                                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary dark:text-mint" />
                            )}
                        </div>
                        {/* shrink-0: at ≤430px every flex child gets min-width:0
                            (globals.css safety net), so this wrapper shrank with a
                            long insurer name while the pill inside it cannot —
                            «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» then hung 12px outside the card and
                            scrolled the page sideways at 320px. The name truncates;
                            the status never gives way. */}
                        <span className="shrink-0" data-fact="policy.rowStatus" data-fact-subject={policy.id} data-fact-value={view.label}>
                            <StatusPill tone={view.tone} label={view.label} icon={false} />
                        </span>
                    </div>

                    {/* Row 2: LOB type (+ asset identifier) + expiry inline */}
                    <p className="text-caption text-muted-foreground">
                        {policy.nickname && (
                            <>
                                {/* Owner-typed, spec v2 §10.1 — the person's own name for it, first. */}
                                <span className="font-semibold text-foreground" data-fact="policy.nickname" data-fact-subject={policy.id} data-fact-value={policy.nickname}>
                                    {policy.nickname}
                                </span>
                                {' · '}
                            </>
                        )}
                        {localizedLob}
                        {policy.familyOwnerName && (
                            <>
                                {' · '}
                                {/* Spec v2 §13: a row from a family wallet says whose it is. */}
                                <span data-fact="policy.familyOwner" data-fact-subject={policy.id} data-fact-value={policy.familyOwnerName}>
                                    {t.wallet.fromFamilyMember.replace('{name}', policy.familyOwnerName)}
                                </span>
                            </>
                        )}
                        {policy.documents?.some((doc) => doc.uploadedBy === 'agent') && (
                            <>
                                {' · '}
                                {/* Spec v2 §12.3 / Journey 6: a document the advisor added is marked as theirs. */}
                                <span data-fact="policy.addedByAdvisor" data-fact-subject={policy.id} data-fact-value="agent">
                                    {t.wallet.addedByAdvisor}
                                </span>
                            </>
                        )}
                        {(policy.sharedWithAgents?.length ?? 0) > 0 && (
                            <>
                                {' · '}
                                {/* A-09: the customer sees which of their policies the advisor can see; the book never says why it has fewer. */}
                                <span data-fact="policy.sharedWithAdvisor" data-fact-subject={policy.id} data-fact-value="shared">
                                    {t.wallet.sharedWithAdvisor}
                                </span>
                            </>
                        )}
                        {assetLabel && (
                            <>
                                {' · '}
                                <span data-fact="asset.identifier" data-fact-subject={policy.id} data-fact-value={assetLabel ?? ""}>
                                    {assetLabel}
                                </span>
                            </>
                        )}
                        {expiryInline && (
                            <>
                                {' · '}
                                {/* «σε 24 ημέρες» — the lifecycle's day count,
                                    subject-scoped so a list of cards never reads
                                    as one key disagreeing with itself. */}
                                <span data-fact="policy.daysRemaining" data-fact-subject={policy.id}>
                                    {expiryInline}
                                </span>
                            </>
                        )}
                    </p>

                </div>
                </div>
            </button>

            {facts.length > 0 && (lifecycle.status === "expired" || lifecycle.status === "cancelled") && <p className="mt-2 text-caption text-status-warning">{t.policyholderExperience.historicalFacts}</p>}
            {facts.length > 0 && (
                // Outside the view button: a tap-to-call chip is itself interactive.
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t.wallet.quickFactsLabel}>
                    {facts.map((fact) => {
                        const tone = fact.tone ?? 'neutral'
                        const body = (
                            <>
                                <span>{fact.label}</span>
                                <span className="font-semibold">{fact.value}</span>
                            </>
                        )
                        const chipClass = `inline-flex min-h-7 items-center gap-1 rounded-full px-2 py-0.5 text-caption ${TONE_CHIP[tone]}`
                        return (
                            <li key={fact.key} data-fact="policy.quickFact" data-fact-subject={`${policy.id}:${fact.key}`} data-fact-value={fact.value}>
                                {fact.href ? (
                                    <a href={fact.href} className={`${chipClass} underline-offset-2 hover:underline`}>{body}</a>
                                ) : (
                                    <span className={chipClass}>{body}</span>
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}

            {hasActions && (
                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-0.5 border-t border-border pt-1">
                    {termPrice && (
                        <p className="flex min-w-0 flex-1 basis-40 flex-wrap items-baseline gap-x-2 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                            {t.wallet.review.termPremium}
                            <span className="text-sm font-semibold tabular-nums text-foreground" data-fact="policy.premium" data-fact-subject={policy.id}>{termPrice}</span>
                        </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-0.5">
                        {showAnalysis && (
                            <CardAction icon={analysisPlan ? LockKeyhole : Search}
                                label={analysisPlan ? t.wallet.analysisPlanAction.replace("{plan}", analysisPlan) : t.dashboard.runAnalysis}
                                onClick={onRunAnalysis} />
                        )}
                        {onViewDocuments && (
                            <CardAction icon={FileText} label={t.wallet.documents} onClick={onViewDocuments} />
                        )}
                        {policy.ownerActions !== false && onShare && (
                            <CardAction icon={Share2} label={t.wallet.shareWithAgent} onClick={onShare} />
                        )}
                        {policy.ownerActions !== false && onDelete && (
                            <CardAction icon={Trash2} label={t.dashboard.delete} onClick={onDelete} destructive />
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}

// ── Skeleton ─────────────────────────────────────────────────────────────────

export function PolicyCardSkeleton() {
    return (
        <div className="pw-card pw-pad-tight">
            <div className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-[10px]" />
                <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-4 w-14 rounded-full" />
                    </div>
                    <Skeleton className="h-2.5 w-32" />
                    <Skeleton className="h-1.5 w-full rounded-full" />
                </div>
            </div>
        </div>
    )
}
