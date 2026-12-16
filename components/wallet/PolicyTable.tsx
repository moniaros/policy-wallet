"use client"

import { AlertCircle, CalendarDays, FileText, MoreVertical, Search, Share2, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Policy } from './types'
import { useLanguage } from '@/contexts/LanguageContext'
import { getDocumentPolicySummary } from '@/lib/wallet/document-insights'
import { getPolicyStatusView } from '@/lib/wallet/policy-status-view'
import { formatDate } from '@/lib/i18n/format'
import { StatusPill } from '@/components/ui/StatusPill'
import { normalizeBranch } from '@/lib/insurance/taxonomy'
import { getBranchIcon } from '@/lib/insurance/branch-icons'
import { cn } from '@/lib/utils'
import { displayInsurerName, displayPolicyNumber, policyAssetIdentifier, policyRowIdentity } from '@/lib/wallet/policy-identity'

interface PolicyTableProps {
    policies: Policy[]
    onViewPolicy?: (policyId: string) => void
    onViewHistory?: (policyId: string) => void
    onRunAnalysis?: (policyId: string) => void
    onDelete?: (policyId: string) => void
    onShare?: (policyId: string) => void
    onViewDocuments?: (policyId: string) => void
}

const POLICIES_PER_PAGE = 10

export function PolicyTable({
    policies,
    onViewPolicy,
    onRunAnalysis,
    onDelete,
    onShare,
    onViewDocuments,
}: PolicyTableProps) {
    const { language, t } = useLanguage()
    const lang: 'el' | 'en' = language === 'el' ? 'el' : 'en'

    const [currentPage, setCurrentPage] = useState(1)
    const [openMenuId, setOpenMenuId] = useState<string | null>(null)
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; origin: string } | null>(null)

    const totalPages = Math.max(1, Math.ceil(policies.length / POLICIES_PER_PAGE))
    const page = Math.min(currentPage, totalPages)
    const currentPolicies = policies.slice((page - 1) * POLICIES_PER_PAGE, page * POLICIES_PER_PAGE)

    useEffect(() => {
        setCurrentPage(1)
    }, [policies.length])

    const closeMenu = () => {
        setOpenMenuId(null)
        setMenuPosition(null)
    }

    // The row menu already had role="menu"/menuitem and aria-expanded; what it
    // lacked was any keyboard exit — Escape did nothing, so a keyboard user who
    // opened it was stuck inside. Focus returns to the row's trigger on close.
    useEffect(() => {
        if (!openMenuId) return
        const trigger = document.getElementById(`policy-actions-${openMenuId}`)
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return
            closeMenu()
            trigger?.focus()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [openMenuId])

    const columns = t.wallet.columns

    return (
        <div className="pw-card overflow-hidden p-0">
            {/* Wide content scrolls inside its own container — the page never scrolls sideways. */}
            <div className="overflow-x-auto">
                <table id="tour-policy-table" className="w-full min-w-[760px] text-left">
                    <thead>
                        <tr className="border-b border-border">
                            <th scope="col" className="px-4 py-3 text-caption font-semibold text-muted-foreground">{columns.policy}</th>
                            <th scope="col" className="px-4 py-3 text-caption font-semibold text-muted-foreground">{columns.type}</th>
                            <th scope="col" className="px-4 py-3 text-caption font-semibold text-muted-foreground">{columns.renewal}</th>
                            <th scope="col" className="px-4 py-3 text-right text-caption font-semibold text-muted-foreground">{columns.annualPremium}</th>
                            <th scope="col" className="px-4 py-3 text-caption font-semibold text-muted-foreground">{columns.status}</th>
                            <th scope="col" className="px-4 py-3 text-right text-caption font-semibold text-muted-foreground">{columns.actions}</th>
                        </tr>
                    </thead>

                    <tbody>
                        {currentPolicies.map((policy) => {
                            const branch = normalizeBranch(policy.lineOfBusiness)
                            const Icon = getBranchIcon(branch.id)
                            const summary = getDocumentPolicySummary(policy, lang, branch.label[lang])
                            const view = getPolicyStatusView(policy, t)
                            const isMenuOpen = openMenuId === policy.id
                            // The asset identifier (plate / address / pet's name),
                            // through the ONE module that owns the line→field rule —
                            // the same identity the card renderer shows, so the two
                            // presentations of one wallet cannot disagree about
                            // which row is which (P5-wallet-01).
                            // EVERY line gets something, not just the ones insuring a thing.
                            // `policyAssetIdentifier` answers for motor/home/pet/vessel/travel
                            // and null for the rest, so two health policies at one insurer
                            // rendered identically. `policyRowIdentity` falls through to the
                            // insured person, then the policy number.
                            // ...but NOT when it falls through to the policy
                            // number: this row already renders that as
                            // `policy.number` below, and printing it twice would
                            // be a duplicate fact on the row the dup-facts metric
                            // exists to catch. `kind` is what makes that
                            // distinguishable without re-deriving it here.
                            const rowIdentity = policyRowIdentity(policy)
                            const assetLabel = rowIdentity.kind === 'number' ? null : rowIdentity.value
                            const isInsurerTitled = summary.assetTitle === displayInsurerName(policy.insurerName)
                            const secondaryIdentity = isInsurerTitled
                                ? displayPolicyNumber(policy.policyNumber)
                                : displayInsurerName(policy.insurerName)
                            // Parts, not a pre-joined string: the identifier and
                            // the second identity are distinct policy facts and
                            // carry their own keys (the renewal timeline's
                            // discipline), so the plate is measurable instead of
                            // an anonymous numeral. Each branch spells its
                            // factKey as a literal — that is what keeps the keys
                            // visible to the registry guard's extractor.
                            const secondaryParts: Array<{ factKey: string; value: string }> = []
                            if (assetLabel) secondaryParts.push({ factKey: 'asset.identifier', value: assetLabel })
                            if (secondaryIdentity) {
                                secondaryParts.push(
                                    isInsurerTitled
                                        ? { factKey: 'policy.number', value: secondaryIdentity }
                                        : { factKey: 'policy.insurer', value: secondaryIdentity }
                                )
                            }

                            // Athens-pinned via the shared helper — the same endDate
                            // the days-left count (below) is computed from in Athens.
                            // A raw UTC render showed the previous day for a policy
                            // ending at Athens midnight, so the date and the day count
                            // in one row could disagree.
                            const renewalLabel = view.endDate
                                ? formatDate(view.endDate, lang)
                                : '—'
                            const daysLeft =
                                view.daysUntilExpiry !== null &&
                                view.daysUntilExpiry >= 0 &&
                                view.daysUntilExpiry <= 60
                                    ? view.daysUntilExpiry
                                    : null

                            return (
                                <tr
                                    key={policy.id}
                                    // Same hook as PolicyCard: the wallet defaults to LIST view, so
                                    // tagging only the grid card left the audit finding no policy at all.
                                    data-testid="policy-card"
                                    onClick={() => onViewPolicy?.(policy.id)}
                                    className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-muted/60"
                                >
                                    {/* Policy — insured asset over insurer, two tight lines */}
                                    <td className="px-4 py-2.5">
                                        <div className="flex items-center gap-2.5">
                                            <span className="pw-card-chip" aria-hidden="true">
                                                <Icon className="h-4 w-4" strokeWidth={1.75} />
                                            </span>
                                            <div className="min-w-0">
                                                <p className="truncate text-body-sm font-semibold text-foreground">
                                                    {summary.assetTitle}
                                                </p>
                                                {/* assetTitle falls back to the insurer when there is no
                                                    vehicle/property to name — don't print it twice. The
                                                    identifier leads: it is the half that tells two rows
                                                    of one insurer apart. */}
                                                <p className="truncate text-caption text-muted-foreground">
                                                    {secondaryParts.map((part, i) => (
                                                        <span key={part.factKey}>
                                                            {i > 0 && <span aria-hidden> · </span>}
                                                            <span data-fact={part.factKey} data-fact-subject={policy.id}>
                                                                {part.value}
                                                            </span>
                                                        </span>
                                                    ))}
                                                </p>
                                            </div>
                                        </div>
                                    </td>

                                    <td className="px-4 py-2.5">
                                        <span className="text-body-sm text-foreground">
                                            {branch.label[lang]}
                                        </span>
                                    </td>

                                    <td className="px-4 py-2.5">
                                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm text-foreground">
                                            <CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                            <span className="tabular-nums" data-fact="policy.endDate" data-fact-subject={policy.id}>{renewalLabel}</span>
                                            {daysLeft !== null && (
                                                <span className="tabular-nums text-caption text-muted-foreground" data-fact="policy.daysRemaining" data-fact-subject={policy.id}>
                                                    ({daysLeft}
                                                    {lang === 'el' ? 'η' : 'd'})
                                                </span>
                                            )}
                                        </span>
                                    </td>

                                    <td className="px-4 py-2.5 text-right">
                                        {summary.premiumDisplay !== null ? (
                                            <span className="text-body-sm font-semibold tabular-nums text-foreground" data-fact="policy.premium" data-fact-subject={policy.id}>
                                                {summary.premiumDisplay}
                                            </span>
                                        ) : (
                                            // A17: an unread premium is a reading that failed, said so in
                                            // the unreadable-value voice — never «0,00 €». The row opens
                                            // the policy, where the source document is one tap away.
                                            <span className="text-caption italic text-muted-foreground" data-premium-unread>
                                                {t.wallet.premiumNotRead}
                                            </span>
                                        )}
                                    </td>

                                    <td className="px-4 py-2.5">
                                        <StatusPill tone={view.tone} label={view.label} />
                                    </td>

                                    <td className="px-4 py-2.5">
                                        <div
                                            className="flex items-center justify-end gap-1"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <button
                                                onClick={() => onViewPolicy?.(policy.id)}
                                                className="pw-soft-button cursor-pointer !px-3.5 !text-caption"
                                            >
                                                {columns.manage}
                                            </button>

                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    const rect = e.currentTarget.getBoundingClientRect()
                                                    const MENU_WIDTH = 240
                                                    const MENU_HEIGHT = 240
                                                    const PAD = 12
                                                    const openUpward = window.innerHeight - rect.bottom < MENU_HEIGHT

                                                    setMenuPosition({
                                                        top: openUpward
                                                            ? Math.max(PAD, rect.top - MENU_HEIGHT - 8)
                                                            : Math.min(
                                                                window.innerHeight - MENU_HEIGHT - PAD,
                                                                rect.bottom + 8
                                                            ),
                                                        left: Math.min(
                                                            window.innerWidth - MENU_WIDTH - PAD,
                                                            Math.max(PAD, rect.right - MENU_WIDTH)
                                                        ),
                                                        origin: openUpward ? 'bottom right' : 'top right',
                                                    })
                                                    if (isMenuOpen) closeMenu()
                                                    else setOpenMenuId(policy.id)
                                                }}
                                                className={cn(
                                                    'grid h-11 w-11 cursor-pointer place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none',
                                                    isMenuOpen
                                                        ? 'bg-muted'
                                                        : 'hover:bg-muted'
                                                )}
                                                id={`policy-actions-${policy.id}`}
                                                aria-label={columns.actions}
                                                aria-expanded={isMenuOpen}
                                                aria-haspopup="menu"
                                            >
                                                <MoreVertical className="h-4 w-4 text-muted-foreground" />
                                            </button>

                                            {isMenuOpen &&
                                                typeof document !== 'undefined' &&
                                                createPortal(
                                                    <>
                                                        <div aria-hidden="true" className="fixed inset-0 z-[9998]" onClick={closeMenu} />
                                                        <div
                                                            role="menu"
                                                            className="animate-in fade-in zoom-in-95 fixed z-[9999] w-60 rounded-2xl border border-border bg-card py-1.5 shadow-2xl duration-150"
                                                            style={{
                                                                top: `${menuPosition?.top ?? 0}px`,
                                                                left: `${menuPosition?.left ?? 0}px`,
                                                                transformOrigin: menuPosition?.origin ?? 'top right',
                                                            }}
                                                        >
                                                            <MenuItem
                                                                icon={Search}
                                                                label={t.dashboard.runAnalysis}
                                                                onClick={() => {
                                                                    onRunAnalysis?.(policy.id)
                                                                    closeMenu()
                                                                }}
                                                            />
                                                            <MenuItem
                                                                icon={FileText}
                                                                label={t.wallet.documents}
                                                                onClick={() => {
                                                                    onViewDocuments?.(policy.id)
                                                                    closeMenu()
                                                                }}
                                                            />
                                                            <MenuItem
                                                                icon={Share2}
                                                                label={t.wallet.shareWithAgent}
                                                                onClick={() => {
                                                                    onShare?.(policy.id)
                                                                    closeMenu()
                                                                }}
                                                            />
                                                            {/* A "Renew policy" item used to appear here on expiring and
                                                                expired policies. PolicyWallet wired it to onRunAnalysis,
                                                                so it was a duplicate of the Run-analysis item above wearing
                                                                a different label: it promised renewal — which this product
                                                                cannot do, having no insurer integration — at the one moment
                                                                the user most needs it to be true, and spent their analysis
                                                                quota instead. The card view never offered it either. */}
                                                            <MenuItem
                                                                icon={Trash2}
                                                                label={t.dashboard.delete}
                                                                destructive
                                                                onClick={() => {
                                                                    onDelete?.(policy.id)
                                                                    closeMenu()
                                                                }}
                                                            />
                                                        </div>
                                                    </>,
                                                    document.body
                                                )}
                                        </div>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>

            {currentPolicies.length === 0 && (
                <div className="px-6 py-10 text-center">
                    <AlertCircle className="mx-auto mb-2 h-6 w-6 text-muted-foreground" aria-hidden="true" />
                    <h3 className="text-body-sm font-semibold text-foreground">{t.dashboard.noPolicies}</h3>
                    <p className="mt-0.5 text-caption text-muted-foreground">{t.dashboard.addFirstPolicy}</p>
                </div>
            )}

            {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                    <button
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={page === 1}
                        className="pw-soft-button cursor-pointer !px-3.5 !text-caption disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {t.dashboard.previous}
                    </button>

                    <span className="text-caption tabular-nums text-muted-foreground">
                        {page} / {totalPages}
                    </span>

                    <button
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={page === totalPages}
                        className="pw-soft-button cursor-pointer !px-3.5 !text-caption disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {t.dashboard.next}
                    </button>
                </div>
            )}
        </div>
    )
}

function MenuItem({
    icon: Icon,
    label,
    onClick,
    destructive,
}: {
    icon: React.ElementType
    label: string
    onClick: () => void
    destructive?: boolean
}) {
    return (
        <button
            role="menuitem"
            onClick={onClick}
            className={cn(
                'flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-body-sm font-medium transition-colors',
                destructive
                    ? 'text-status-danger hover:bg-status-danger-tint'
                    : 'text-foreground hover:bg-muted'
            )}
        >
            <Icon className="h-4 w-4" />
            {label}
        </button>
    )
}
