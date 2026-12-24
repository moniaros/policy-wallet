import Link from "next/link"
import { ArrowRight, Shield } from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { BranchTileState } from "@/lib/insurance/branch-page"
import { CardHead } from "@/components/dashboard/home/CardHead"

export interface CoverageMapEntry {
    id: string
    icon: LucideIcon
    label: string
    state: BranchTileState
    stateLabel: string
}

/** The state pill: word + tone. Colour is never the only carrier. */
const PILL_STYLES: Record<BranchTileState, string> = {
    covered: "bg-primary-soft text-primary dark:text-mint",
    // Amber means gap — "attention" is the one state that earns it.
    attention: "bg-status-warning-tint text-status-warning",
    // §2.2: not owning a product is not a finding — this used to be rose.
    not_held: "border border-border bg-card text-foreground/70",
    neutral: "bg-card text-muted-foreground",
    // A document on file that was never read as a policy: something to look
    // at, not a finding (never amber) and not cover (never the primary tint).
    unread: "bg-status-info-tint text-status-info",
}

/**
 * Branch coverage map — one tile per insurance branch with its
 * covered / attention / not-held / neutral state, linking to the branch page.
 * Server component; entries and copy arrive pre-resolved (states derive
 * from lib/insurance/branch-page buildBranchOverview).
 *
 * The state is a WORD in a pill rather than a dot with an aria-label — the map
 * is the product's thesis surface and its states must read without a legend.
 */
export function BranchCoverageMap({
    entries,
    labels,
    className,
    headingAs = "h2",
}: {
    /** "p" inside a marketing sample: keeps app h2s out of the public outline (SEO review 2026-10 S4). */
    headingAs?: "h2" | "p"
    entries: CoverageMapEntry[]
    labels: { kicker: string; viewAll: string }
    className?: string
}) {
    const isQuiet = (entry: CoverageMapEntry) => entry.state === "neutral" || entry.state === "not_held"
    const told = entries.filter((entry) => !isQuiet(entry))
    const quiet = new Map<string, CoverageMapEntry[]>()
    for (const entry of entries.filter(isQuiet)) quiet.set(entry.stateLabel, [...(quiet.get(entry.stateLabel) ?? []), entry])

    return (
        <section className={cn("pw-card pw-pad @container", className)} aria-labelledby="coverage-map-heading">
            <CardHead
                as={headingAs}
                icon={Shield}
                title={labels.kicker}
                id="coverage-map-heading"
                meta={
                    <Link
                        // The lens NAMED, not implied. «Όλοι οι κλάδοι» continues
                        // this map into the branch lens that absorbed /branches
                        // (V2-P2-03) — the same convention the monitor card uses
                        // for its lens (`?lens=risk`). Bare `/protection` here was
                        // one of the four undifferentiated offers of that page the
                        // duplicate-actions metric gated on /dashboard (§11
                        // metric 7); the hero CTA is the page's one generic entry.
                        href="/protection?lens=branch"
                        className="pw-soft-button !px-3.5 !text-caption"
                    >
                        {labels.viewAll}
                        <ArrowRight className="h-3 w-3" aria-hidden />
                    </Link>
                }
            />
            {/* Container query, not a viewport one: the map sizes to ITS width, so
                it is a list inside a narrow column (and inside the marketing site's
                phone frames, where the viewport is wide but the screen is 390px) and
                three-up wherever it has the room. As two-up tiles on a phone the
                state broke over two lines inside its own pill. */}
            {told.length > 0 && (
                <div className="mt-4 grid gap-2 @sm:grid-cols-3">
                    {told.map((entry) => (
                        <Link
                            key={entry.id}
                            href={`/protection/${entry.id}`}
                            title={entry.stateLabel}
                            className={cn(
                                "pw-subcard flex min-h-12 items-center justify-between gap-x-3 gap-y-2.5 px-3 py-2.5 transition-colors @sm:flex-col @sm:items-start @sm:justify-start @sm:p-3",
                                // Attention tiles carry the gap tint on the surface as
                                // well as the pill — the one place the page spends
                                // amber at area scale, because "where cover ends" is
                                // the question the map exists to answer.
                                entry.state === "attention" && "!bg-status-warning-tint/60 dark:!bg-status-warning-tint/40"
                            )}
                        >
                            <span className="flex min-w-0 items-center gap-2">
                                <entry.icon className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden />
                                {/* Wraps rather than truncates: the label is the tile's whole meaning. */}
                                <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                                    {entry.label}
                                </span>
                            </span>
                            <span
                                className={cn(
                                    "inline-flex w-fit max-w-[60%] shrink-0 items-center rounded-full px-2 py-0.5 text-caption font-semibold [overflow-wrap:anywhere] @sm:max-w-full",
                                    PILL_STYLES[entry.state]
                                )}
                            >
                                {entry.stateLabel}
                            </span>
                        </Link>
                    ))}
                </div>
            )}
            {/* Lines with nothing to report share ONE statement of that state instead of
                repeating it in a tile each: six grey «Δεν έχει αξιολογηθεί» pills
                outweighed the three lines that needed a look. */}
            {[...quiet].map(([stateLabel, group]) => (
                <div key={stateLabel} className="mt-4">
                    <p className="text-caption font-semibold text-muted-foreground">{stateLabel}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                        {group.map((entry) => (
                            <li key={entry.id}>
                                <Link
                                    href={`/protection/${entry.id}`}
                                    title={entry.stateLabel}
                                    className="pw-subcard inline-flex min-h-11 items-center gap-2 px-3 text-sm font-medium text-foreground hover:underline"
                                >
                                    <entry.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                    {entry.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </section>
    )
}
