/**
 * The home page's answer to "am I covered right now?" — one row per thing the
 * household insures (PW-ASSET-01 Stage 1).
 *
 * A car with three policies is one row here instead of three. Each row is a
 * DOOR to that asset in the wallet, where every policy is listed with its own
 * status and its own link; nothing here stands in for them.
 *
 * Policies that insure no single thing keep their own policy rows, passed in as
 * `children` under «Υπόλοιπα ασφαλιστήρια». The first version dropped them for a
 * sentence, and a health policy ending in ten days vanished from the first
 * screen (REVIEW.md M6).
 *
 * It prints no total. The home page reads the viewer's own policies and the
 * wallet also lists a family wallet's, so a total here could disagree with the
 * wallet's — and one number saying two things is the defect this page was
 * rebuilt to stop.
 */
import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { AssetSummary } from './AssetSummary'
import type { AssetCopy, AssetView } from '@/lib/assets/asset-view'

/** Past this the home page links to the wallet instead of growing. */
export const HOME_ASSET_ROWS = 5

export function HomeAssetsSection({
    views,
    hasMorePolicies,
    copy,
    allPoliciesLabel,
    addLabel,
    capacityNotice,
    children,
}: {
    /** Already in the order to show them. */
    views: AssetView[]
    /** More ungrouped policies exist than the rows passed as `children`. */
    hasMorePolicies: boolean
    copy: AssetCopy
    allPoliciesLabel: string
    addLabel: string
    capacityNotice?: ReactNode
    /** The policy rows of the policies that belong to no asset, if any. */
    children?: ReactNode
}) {
    const shown = views.slice(0, HOME_ASSET_ROWS)

    return (
        <section className="pw-card pw-pad" aria-labelledby="home-assets-heading" data-testid="home-assets">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="home-assets-heading" className="text-body-lg font-semibold tracking-tight">{copy.heading}</h2>
                <Link href="/wallet" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline dark:text-mint">
                    {allPoliciesLabel}
                </Link>
            </div>
            <ul className="mt-1 divide-y divide-border">
                {shown.map((view) => (
                    <li key={view.id} data-testid="home-asset-row">
                        <Link
                            href={`/wallet#asset-${view.id}`}
                            className="flex min-h-11 items-center gap-3 rounded-lg py-3 focus-visible:outline-2 focus-visible:outline-primary"
                        >
                            <span className="min-w-0 flex-1"><AssetSummary view={view} /></span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </Link>
                    </li>
                ))}
            </ul>
            {children ? (
                <div className="mt-2 border-t border-border pt-4">
                    <h3 className="text-sm font-semibold text-foreground">{copy.remainder}</h3>
                    {children}
                </div>
            ) : null}
            {/* A sentence, not a second link: the heading's link already opens
                the wallet, and this page's contract is that no two doors open
                the same page in different words. No number either — see the
                file header. */}
            {(hasMorePolicies || views.length > shown.length) && (
                <p className="mt-2 text-sm text-muted-foreground" data-testid="home-assets-more">{copy.home.remainderNote}</p>
            )}
            {capacityNotice ?? <Link href="/wallet/add" className="pw-soft-button mt-3">{addLabel}</Link>}
        </section>
    )
}
