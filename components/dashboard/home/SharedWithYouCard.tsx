import Link from "next/link"
import { ChevronRight, Users } from "lucide-react"
import { CardHead } from "./CardHead"

export interface SharedWithYouLabels {
    title: string
    lead: string
    /** «1 ασφαλιστήριο» — no placeholder. */
    countOne: string
    /** «{count} ασφαλιστήρια» — `{count}` is rendered as its own element. */
    countMany: string
}

/**
 * «Μοιρασμένα μαζί σας» — what other people's wallets share with this person
 * (spec v2 §13; journeys audit 2026-11-25, B9).
 *
 * /wallet lists the family's shared policies; the home used to say nothing
 * about them, so a member who holds nothing of their own read an empty home
 * over a wallet that was not empty. The counts come from
 * lib/wallet/family-visibility.ts — the set /wallet lists — and every row is a
 * door to that list. The lead states the page's own scope: the figures around
 * this card are the person's own policies, never these.
 *
 * Renders nothing when nothing is shared: an absent row is not a claim.
 */
export function SharedWithYouCard({
    wallets,
    labels,
}: {
    wallets: Array<{ ownerLabel: string; count: number }>
    labels: SharedWithYouLabels
}) {
    if (wallets.length === 0) return null
    return (
        <section className="pw-card pw-pad" aria-labelledby="home-shared-heading" data-testid="home-shared-with-you">
            <CardHead icon={Users} title={labels.title} id="home-shared-heading" />
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{labels.lead}</p>
            <ul className="mt-3 divide-y divide-border">
                {wallets.map((wallet, index) => {
                    const [before, after] = wallet.count === 1 ? [labels.countOne, ""] : splitCount(labels.countMany)
                    return (
                        <li key={`${index}-${wallet.ownerLabel}`}>
                            <Link
                                href="/wallet"
                                className="group flex min-h-11 items-center justify-between gap-3 py-3 focus-visible:outline-2 focus-visible:outline-primary"
                            >
                                <span className="min-w-0 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                                    {wallet.ownerLabel}
                                </span>
                                <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                                    <span>
                                        {wallet.count === 1 ? (
                                            <span data-count="family.sharedPolicyCount" data-count-subject={String(index)}>
                                                {before}
                                            </span>
                                        ) : (
                                            <>
                                                {before}
                                                <span data-count="family.sharedPolicyCount" data-count-subject={String(index)}>
                                                    {wallet.count}
                                                </span>
                                                {after}
                                            </>
                                        )}
                                    </span>
                                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                                </span>
                            </Link>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}

/** «{count} ασφαλιστήρια» → ["", " ασφαλιστήρια"]; a template without the token keeps its text. */
function splitCount(template: string): [string, string] {
    const at = template.indexOf("{count}")
    if (at === -1) return [template, ""]
    return [template.slice(0, at), template.slice(at + "{count}".length)]
}
