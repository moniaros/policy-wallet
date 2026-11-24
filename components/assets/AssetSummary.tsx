/**
 * The inside of one asset row — the same on the home page and in the wallet.
 *
 * No hooks and no "use client": the home page renders it on the server, the
 * wallet inside a client tree. Every string arrives finished from
 * `lib/assets/asset-view.ts`; this file decides layout only.
 *
 * Built from spans so it is valid inside both a <summary> and a link, and it
 * never truncates: «ΙΚΧ-1234» cut to «ΙΚΧ-12…» is no longer an identifier.
 * Long Greek wraps; the row grows.
 */
import { getBranchIcon } from '@/lib/insurance/branch-icons'
import type { AssetView } from '@/lib/assets/asset-view'
import type { AssetType } from '@/lib/assets/derive-assets'

/** The glyph a single policy of that family already carries, so one car never has two icons. */
const ICON_BRANCH: Readonly<Record<AssetType, string>> = {
    vehicle: 'motor',
    property: 'home',
    pet: 'pet',
    vessel: 'boat',
}

export function AssetSummary({ view, ownerNote = null }: { view: AssetView; ownerNote?: string | null }) {
    // Held on an object: `const Icon = …` reads as creating a component during
    // render to react-hooks/static-components (same note as PolicyCard).
    const glyph = { Icon: getBranchIcon(ICON_BRANCH[view.type]) }
    const underLabel = [view.secondary, ownerNote].filter(Boolean).join(' · ')

    return (
        <span className="flex min-w-0 flex-1 items-start gap-3">
            <span className="pw-card-chip" aria-hidden="true">
                <glyph.Icon className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
                <span
                    className="block break-words text-body-sm font-semibold text-foreground"
                    data-fact="asset.label"
                    data-fact-subject={view.id}
                    data-fact-value={view.primary}
                >
                    {view.primary}
                </span>
                {underLabel && (
                    <span className="mt-0.5 block break-words text-caption text-muted-foreground">{underLabel}</span>
                )}
                <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                        className={`inline-flex rounded-full px-2 py-1 text-caption font-semibold ${view.pillClass}`}
                        data-fact="asset.status"
                        data-fact-subject={view.id}
                        data-fact-value={view.statusText}
                    >
                        {view.statusText}
                    </span>
                    {/* Only the denominator carries the key: the count scan reads
                        the first number in a marked element, and «2 από 3» would
                        report 2 under a key that means 3. */}
                    <span className="text-caption text-muted-foreground">
                        {view.countBefore}
                        <span data-count="asset.policyCount" data-count-subject={view.id}>{view.policyCount}</span>
                        {view.countAfter}
                    </span>
                </span>
                {view.notes.length > 0 && (
                    <span className="mt-1 block text-caption text-muted-foreground">{view.notes.join(' · ')}</span>
                )}
                {view.cost && (
                    <span className="mt-1 block text-caption text-muted-foreground">
                        <span
                            className={view.cost.unread ? undefined : 'font-semibold text-foreground'}
                            data-fact="asset.cost"
                            data-fact-subject={view.id}
                            data-fact-value={view.cost.text}
                        >
                            {view.cost.text}
                        </span>
                        {view.costExclusions.length > 0 && ` · ${view.costExclusions.join(' · ')}`}
                    </span>
                )}
            </span>
        </span>
    )
}
