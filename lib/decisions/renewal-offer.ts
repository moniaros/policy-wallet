import type { CoverReading, Offer } from "./records"

/**
 * What one offer costs against what is paid today.
 *
 * Every figure is the policy's or the person's. The two costs answer the question a
 * premium alone hides: the cheaper policy is the dearer one in the year something
 * happens. Nothing here says which offer to take.
 *
 * Pure.
 */
export interface Terms { premium: number | null; excess: number | null; limit: number | null }

export interface OfferReading {
    /** Against today's premium; negative is cheaper. Null while either is unknown. */
    premiumChange: number | null
    /** The cost of a term with no loss, and with one loss at least as large as the excess. */
    quiet: number | null
    oneLoss: number | null
    /**
     * Two offers that pull in opposite directions: a lower premium with a higher excess,
     * or the reverse. After how many terms without a loss the two cost the same.
     */
    evens: { terms: number; saves: number; risks: number; direction: "higherExcess" | "lowerExcess" } | null
    limitChange: number | null
    cover: CoverReading
}

const cents = (value: number) => Math.round(value * 100) / 100
const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : cents(a - b))

export function readTerms(terms: Terms): Pick<OfferReading, "quiet" | "oneLoss"> {
    return {
        quiet: terms.premium,
        oneLoss: terms.premium === null || terms.excess === null ? null : cents(terms.premium + terms.excess),
    }
}

export function readOffer(current: Terms, offer: Offer): OfferReading {
    const premiumChange = minus(offer.premium, current.premium)
    const excessChange = minus(offer.excess, current.excess)
    const opposite = premiumChange !== null && excessChange !== null && premiumChange * excessChange < 0
    return {
        premiumChange,
        ...readTerms(offer),
        evens: opposite
            ? {
                terms: Math.abs(excessChange) / Math.abs(premiumChange),
                saves: Math.abs(premiumChange),
                risks: Math.abs(excessChange),
                direction: excessChange > 0 ? "higherExcess" : "lowerExcess",
            }
            : null,
        limitChange: minus(offer.limit, current.limit),
        cover: offer.cover,
    }
}

/** The lowest of the known costs, named only when every option could be worked out: an unknown is not a loser. */
export function lowest(costs: readonly (number | null)[]): number | null {
    if (costs.length < 2 || costs.some((c) => c === null)) return null
    const least = Math.min(...(costs as number[]))
    return costs.filter((c) => c === least).length === 1 ? costs.indexOf(least) : null
}
