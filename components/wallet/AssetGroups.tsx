"use client"

/**
 * The wallet arranged by what is insured (PW-ASSET-01 Stage 1).
 *
 * One row per derived asset — a car with three policies is ONE row — and the
 * row opens to list every policy on it. ASSET-REFRAME-SPEC §2 is the contract:
 *
 *  - arrangement only: every policy stays reachable through its own link to
 *    `/wallet/[id]`, and the row's heading is never one of those links;
 *  - each policy inside is still identified by insurer and policy number, and
 *    still shows its OWN status. The row's statement is a summary with its
 *    denominator, not a status the policies inherit.
 *
 * A native <details>: it works without JavaScript, the summary is the 44px
 * touch target, and «3 ασφαλιστήρια» sits on the control that reveals the three.
 */
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { AssetSummary } from '@/components/assets/AssetSummary'
import { StatusPill } from '@/components/ui/StatusPill'
import type { AssetCopy, AssetView } from '@/lib/assets/asset-view'
import { ASSET_TYPE_ORDER } from '@/lib/assets/derive-assets'
import { normalizeBranch } from '@/lib/insurance/taxonomy'
import { policyLabel } from '@/lib/wallet/policy-identity'
import type { StatusTone } from '@/lib/wallet/policy-status-view'
import type { Policy } from './types'

/** A server-built row joined to the policies this page lists (for their labels only). */
export interface AssetGroupRow {
    view: AssetView
    /** «Από {name}» when the asset belongs to a family wallet's owner. */
    ownerNote: string | null
    /** In the wallet's own order. `tone` and `label` are the server's: the pill the policy's own card shows. */
    members: Array<{ policy: Policy; tone: StatusTone; label: string }>
}

export function AssetGroups({
    rows,
    copy,
    language,
    policyFallbackLabel,
}: {
    rows: AssetGroupRow[]
    copy: AssetCopy
    language: 'el' | 'en'
    /** What a policy is called when neither insurer nor number was read. */
    policyFallbackLabel: string
}) {
    return (
        <div className="space-y-5">
            {ASSET_TYPE_ORDER.map((type) => {
                const ofType = rows.filter((row) => row.view.type === type)
                if (ofType.length === 0) return null
                return (
                    <div key={type}>
                        <h3 className="mb-2 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                            {copy.types[type]}
                        </h3>
                        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {ofType.map(({ view, ownerNote, members }) => (
                                <details
                                    key={view.id}
                                    id={`asset-${view.id}`}
                                    data-testid="asset-row"
                                    className="group pw-card pw-pad-tight"
                                >
                                    <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                                        <AssetSummary view={view} ownerNote={ownerNote} />
                                        <ChevronDown
                                            className="mt-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                                            aria-hidden="true"
                                        />
                                    </summary>
                                    <ul
                                        className="mt-3 divide-y divide-border border-t border-border"
                                        aria-label={copy.membersLabel.replace('{label}', view.primary)}
                                    >
                                        {members.map(({ policy, tone, label }) => (
                                            <li key={policy.id}>
                                                <Link
                                                    href={`/wallet/${policy.id}`}
                                                    data-testid="asset-member"
                                                    className="flex min-h-11 items-center justify-between gap-3 rounded-lg py-3 focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    <span className="min-w-0">
                                                        <span className="block break-words text-body-sm font-semibold text-foreground">
                                                            {normalizeBranch(policy.lineOfBusiness).label[language]}
                                                        </span>
                                                        <span className="block break-words text-caption text-muted-foreground">
                                                            {policyLabel(policy, policyFallbackLabel)}
                                                        </span>
                                                    </span>
                                                    {/* shrink-0: the label beside it wraps; the pill never gives way (see PolicyCard). */}
                                                    <span className="shrink-0" data-fact="policy.rowStatus" data-fact-subject={policy.id} data-fact-value={label}>
                                                        <StatusPill tone={tone} label={label} icon={false} />
                                                    </span>
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            ))}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}
