/**
 * What the policies on one asset cost — and only when the documents say.
 *
 * `calculatePremiumFootprintDetailed` is reused as-is, so an asset's figure
 * obeys the wallet total's rules: policies in force only, one currency, never
 * multiplied by a payment frequency, and every exclusion counted rather than
 * absorbed. The figure is NEVER estimated and NEVER annualised:
 *
 *  - no policy in force → there is nothing to sum, and nothing is shown;
 *  - in force but no premium was recorded → «not read», never zero. A stored
 *    0 is the upload default, not a premium (`hasRecordedPremium`);
 *  - «/έτος» is only true when every policy in the sum runs for about a year.
 *    `premiumAmount` is the premium for the policy TERM, so a six-month motor
 *    policy's figure is a six-month figure and is labelled as one.
 *
 * ONE MORE THING THE TOTAL LEAVES OUT. The footprint counts a policy number
 * once however many times it was uploaded ("same number twice = one economic
 * exposure"). The asset row's «2 ασφαλιστήρια» counts rows. So the same row
 * could say two policies and price one without saying why (REVIEW.md M5);
 * `duplicateCount` is how many rows the sum skipped for that reason.
 */
import { resolvePolicyLifecycle } from '@/lib/policy-status'
import {
    calculatePremiumFootprintDetailed,
    hasRecordedPremium,
    isPremiumBearing,
    premiumCurrencyOf,
    selectPremiumBearingPolicies,
    type PremiumFootprint,
    type PremiumPolicyLike,
} from '@/lib/wallet/premium-footprint'

export type AssetCostPolicy = PremiumPolicyLike & { startDate?: Date | string | null }

export type AssetCost =
    /** Nothing is in force, so there is no current cost to state. */
    | { state: 'none' }
    /** Cover is in force but no premium was read off any of it. */
    | { state: 'unread'; footprint: PremiumFootprint }
    | {
        state: 'stated'
        amount: number
        currency: string
        /** Every policy in the sum runs for about one year. */
        annual: boolean
        /** In-force rows left out because another row carries the same policy number. */
        duplicateCount: number
        footprint: PremiumFootprint
    }

const DAY_MS = 86_400_000
/** "About a year": 365 days give or take a month, so a 12-month term with odd day counts still reads as annual. */
const ANNUAL_TERM_DAYS = { min: 335, max: 395 } as const

function isAnnualTerm(policy: AssetCostPolicy, now: Date): boolean {
    const end = resolvePolicyLifecycle(policy, now).endDate
    const start = policy.startDate ? new Date(policy.startDate) : null
    if (!end || !start || Number.isNaN(start.getTime())) return false
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS)
    return days >= ANNUAL_TERM_DAYS.min && days <= ANNUAL_TERM_DAYS.max
}

/** `now` is required: the cost must be resolved at the same instant as the statuses beside it. */
export function resolveAssetCost(policies: AssetCostPolicy[], now: Date): AssetCost {
    const footprint = calculatePremiumFootprintDetailed(policies, now)
    if (footprint.countedPolicies === 0) return { state: 'none' }

    const selected = selectPremiumBearingPolicies(policies, now).policies
    // The policies the total was summed over: in force, in the footprint's currency.
    // `premiumCurrencyOf` and `hasRecordedPremium` are the footprint's own, so
    // "counted" and "priced" here cannot drift from the total they describe.
    // A single document can still show its original, unrecognised currency
    // text (e.g. EURO). Never add it to another amount or infer a currency.
    const raw = selected[0]
    if (selected.length === 1 && raw.premiumCurrency?.trim() && !hasRecordedPremium(raw)
        && Number.isFinite(Number(raw.premiumAmount)) && Number(raw.premiumAmount) > 0) {
        return {
            state: 'stated',
            amount: Number(raw.premiumAmount),
            currency: raw.premiumCurrency.trim(),
            annual: isAnnualTerm(raw, now),
            duplicateCount: policies.filter(p => isPremiumBearing(p, now)).length - selected.length,
            footprint: { ...footprint, unknownPremiumCount: 0 },
        }
    }
    const counted = selected.filter((policy) => premiumCurrencyOf(policy) === footprint.currency)
    const priced = counted.filter(hasRecordedPremium)
    if (priced.length === 0) return { state: 'unread', footprint }

    return {
        state: 'stated',
        amount: footprint.total,
        currency: footprint.currency,
        annual: priced.every((policy) => isAnnualTerm(policy, now)),
        duplicateCount: policies.filter((policy) => isPremiumBearing(policy, now)).length - selected.length,
        footprint,
    }
}
