/**
 * The asset rows of a page — built ONCE, on the server, at ONE instant.
 *
 * CLAUDE.md: "Status, expiry and any countdown come from ONE call… Pass the
 * server's values down; never re-derive them." The first version of this
 * feature composed the home page's rows on the server and the wallet's in the
 * browser, so around Athens midnight one car read «Λήγει σε 12 ημέρες» on one
 * page and «σε 11» on the other, and at the 30-day boundary green on one and
 * red on the other (REVIEW.md M3). Both pages now call this, with the request's
 * `now`, and the wallet's client component only lays the result out.
 *
 * Everything a row says comes from here: which policies are one asset
 * (`deriveAssets`), each policy's own status (`getPolicyStatusView`, the same
 * call a policy card makes), the asset's statement and cost (`buildAssetView`,
 * `resolveAssetCost`). The members carry the pill their own card would show, so
 * the row and the policies inside it are resolved together and cannot disagree.
 */
import type { FormatLanguage } from '@/lib/i18n/format'
import { getPolicyStatusView, type StatusTone } from '@/lib/wallet/policy-status-view'
import type { PremiumExclusionCopy } from '@/lib/wallet/premium-exclusion-note'
import { resolveAssetCost, type AssetCostPolicy } from './asset-cost'
import { buildAssetView, type AssetCopy, type AssetView } from './asset-view'
import { deriveAssets, type AssetPolicySource } from './derive-assets'

export type AssetRowPolicy = AssetPolicySource & AssetCostPolicy & {
    id: string
    /** Null when the document was never analysed. */
    lastAnalyzedAt?: Date | string | null
    /** «Από {name}» for a family wallet owner's policy; null for the viewer's own. */
    ownerNote?: string | null
}

/** One policy inside an asset row, with the pill its own card would show. */
export interface AssetRowMember {
    policyId: string
    tone: StatusTone
    label: string
}

export interface AssetRow {
    view: AssetView
    ownerNote: string | null
    /** In the order the page listed its policies. Never empty. */
    members: AssetRowMember[]
}

export interface AssetRows {
    /** Type order, then first appearance (`deriveAssets`). A surface may re-order; it may not re-compose. */
    rows: AssetRow[]
    /** Policies that belong to no asset, in the order given. */
    ungroupedIds: string[]
}

/** The slices of a translation bundle the rows are worded from. */
export interface AssetRowsCopy {
    assets: AssetCopy
    status: PremiumExclusionCopy
    /** `t.policyStatus` — read by `getPolicyStatusView` for each member's label. */
    policyStatus: Record<string, string>
}

export function buildAssetRows<P extends AssetRowPolicy>(
    policies: readonly P[],
    copy: AssetRowsCopy,
    language: FormatLanguage,
    now: Date
): AssetRows {
    const derived = deriveAssets(policies)
    const rows = derived.assets.map((asset): AssetRow => {
        try {
            const statuses = asset.policies.map((policy) => ({
                policy,
                status: getPolicyStatusView(policy, copy, now),
            }))
            return {
                view: buildAssetView(
                    asset,
                    statuses.map(({ policy, status }) => ({
                        key: status.key,
                        endDate: status.endDate,
                        daysUntilExpiry: status.daysUntilExpiry,
                        // Only a definite "never analysed" is said. A page that
                        // did not load the field says nothing about it.
                        analysed: policy.lastAnalyzedAt === undefined ? undefined : Boolean(policy.lastAnalyzedAt || (policy.acordData as { extraction?: unknown } | null)?.extraction),
                    })),
                    resolveAssetCost(asset.policies, now),
                    copy.assets,
                    copy.status,
                    language
                ),
                ownerNote: asset.policies[0].ownerNote ?? null,
                members: statuses.map(({ policy, status }) => ({ policyId: policy.id, tone: status.tone, label: status.label })),
            }
        } catch (error) {
            // Name the policies, so the log says WHICH document was irregular.
            // The caller falls back to the plain list for the whole page: a row
            // dropped on its own would hide policies, which is worse.
            const ids = asset.policies.map((policy) => policy.id).join(', ')
            throw new Error(`asset row for policies [${ids}]: ${error instanceof Error ? error.message : String(error)}`)
        }
    })
    return { rows, ungroupedIds: derived.ungrouped.map((policy) => policy.id) }
}
