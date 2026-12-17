import { resolveInsurerDisplay } from './insurer-registry'
import { displayPolicyNumber } from './policy-identity'
import { resolvePolicyLifecycle, type PolicyStatus } from '@/lib/policy-status'
import { IN_FORCE_KEYS } from '@/lib/wallet/policy-status-view'

export type PremiumPolicyLike = {
    id?: string
    policyNumber?: string | null
    insurerName?: string | null
    status?: string | null
    startDate?: Date | string | null
    endDate?: string | Date | null
    premiumAmount?: unknown
    premiumCurrency?: string | null
    acordData?: unknown
}

/**
 * Live economic exposure IS cover that is in force — one definition, imported
 * from the status module rather than restated here, so a premium total and the
 * rest of the wallet can never disagree about what "in force" means.
 */
const PREMIUM_BEARING_STATUSES: ReadonlySet<PolicyStatus> = new Set(
    IN_FORCE_KEYS.filter((key): key is PolicyStatus => key !== 'analyzing')
)

/**
 * Stored workflow states that are not a real policy yet (still extracting) or
 * any more (soft-deleted). `resolvePolicyLifecycle` does not model these, so
 * they have to be screened out before it runs.
 */
const NON_POLICY_STORED_STATUSES = new Set(['analyzing', 'deleted'])

/**
 * The single predicate for "does this policy's premium count towards a total".
 *
 * Never test `policy.status === 'active'` instead: the stored status is an
 * ingestion state that nothing ever recomputes — no code path writes 'expired'
 * or 'cancelled' onto a policy — so it matches every policy the user has ever
 * uploaded, forever. Only the resolved lifecycle knows the real end date.
 */
export function isPremiumBearing(policy: PremiumPolicyLike, now: Date = new Date()): boolean {
    if (!policy) return false
    if (NON_POLICY_STORED_STATUSES.has((policy.status || '').toLowerCase())) return false

    return PREMIUM_BEARING_STATUSES.has(resolvePolicyLifecycle(policy, now).status)
}

export interface PremiumFootprint {
    /** Total recorded term premiums of policies in force today. */
    total: number
    /** In-force policies excluding other priced currencies, including those missing a price. */
    countedPolicies: number
    /** The currency `total` is denominated in — the majority one in force. */
    currency: string
    /**
     * In-force policies stated in a DIFFERENT currency, left out of `total`.
     * Summing across currencies without conversion yields a wrong number; this
     * is the count that lets the UI say the figure is partial rather than
     * silently absorbing them into a euro sum.
     */
    otherCurrencyCount: number
    /**
     * In-force policies whose premium was never extracted. They are counted as
     * cover but contribute 0 to `total`, so without this the footprint silently
     * understates what the household actually spends — the same honesty the
     * unknown-duration count already provides, for the other missing field.
     */
    unknownPremiumCount: number
    /**
     * Policies left out because no trustworthy end date exists. Surfaced so the
     * UI can say so — a total that silently drops them is a lie by omission.
     */
    unknownDurationCount: number
}

export interface PremiumBearingSelection<T extends PremiumPolicyLike> {
    /**
     * The policies in force today, with duplicate uploads of the same policy
     * number collapsed to the row holding the current term. Every figure derived
     * from a premium total — the total itself, the per-branch breakdown, the
     * "active policies" count — must come off this one list, or they disagree.
     */
    policies: T[]
    unknownDurationCount: number
}

export function selectPremiumBearingPolicies<T extends PremiumPolicyLike>(
    policies: T[],
    now: Date = new Date()
): PremiumBearingSelection<T> {
    let unknownDurationCount = 0

    const byPolicyNumber = new Map<string, { policy: T; endTime: number }>()
    const unnumbered: T[] = []

    for (const policy of policies ?? []) {
        if (!policy) continue
        if (NON_POLICY_STORED_STATUSES.has((policy.status || '').toLowerCase())) continue

        const lifecycle = resolvePolicyLifecycle(policy, now)
        if (lifecycle.status === 'unknown_duration') {
            unknownDurationCount++
            continue
        }
        if (!PREMIUM_BEARING_STATUSES.has(lifecycle.status)) continue

        // A policy number is local to the issuing insurer. Use the same
        // canonical brand as the wallet so its total agrees with the home page.
        const number = displayPolicyNumber(policy.policyNumber)?.toLowerCase()
        const insurer = resolveInsurerDisplay(policy.insurerName).displayName.toLowerCase()
        const key = number && insurer ? JSON.stringify([insurer, number]) : null
        if (!key) {
            unnumbered.push(policy)
            continue
        }

        // Same insurer and number = one economic exposure. Keep the current term.
        const endTime = lifecycle.endDate?.getTime() ?? 0
        const existing = byPolicyNumber.get(key)
        if (!existing || endTime > existing.endTime) {
            byPolicyNumber.set(key, { policy, endTime })
        }
    }

    return {
        policies: [...[...byPolicyNumber.values()].map((entry) => entry.policy), ...unnumbered],
        unknownDurationCount,
    }
}

export function premiumCode(value?: string | null) {
    const code = value?.trim().toUpperCase()
    return code && /^[A-Z]{3}$/.test(code) ? code : null
}

/** Historical uploads used zero for missing prices. New uploads leave these null. */
export function hasRecordedPremium(policy: PremiumPolicyLike): boolean {
    // Legacy callers may omit the field. An explicit null means the document supplied no denomination.
    if (policy.premiumCurrency !== undefined && !premiumCode(policy.premiumCurrency)) return false
    const raw = policy.premiumAmount
    if (raw === null || raw === undefined) return false
    const premium = Number(raw)
    return Number.isFinite(premium) && premium > 0
}

/**
 * The premium, NOT multiplied by anything.
 *
 * `premiumAmount` is already the total for the policy TERM — `ai/prompts.ts`
 * instructs the model: "premiumAmount is the premium the customer PAYS for the
 * policy term … If the document shows an installment plan, report the total
 * premium for the term and capture the plan in premiumFrequency."
 *
 * So `policy.premiumFrequency` is the PAYMENT PLAN — the product labels it
 * «Συχνότητα πληρωμής» / "Payment frequency" — and describes how that total is
 * settled, not the unit it is quoted in. Annualising by it would multiply an
 * already-annual figure by up to twelve. The contract is asserted in
 * tests/unit/premium-term-semantics.test.ts, because it is stated only inside
 * the extraction prompt, nowhere near the surfaces that consume the number.
 *
 * A policy counted as "left out" (`hasRecordedPremium` false) adds nothing: it
 * is never also summed.
 */
function premiumOf(policy: PremiumPolicyLike): number {
    return hasRecordedPremium(policy) ? Number(policy.premiumAmount) : 0
}

/**
 * The currency a policy's premium is stated in. `premiumCurrency` is populated
 * from the document by extraction, so it is whatever the policy actually says.
 */
export function premiumCurrencyOf(policy: PremiumPolicyLike): string {
    const raw = String(policy.premiumCurrency ?? '').trim().toUpperCase()
    return raw || 'EUR'
}

export function calculatePremiumFootprintDetailed(
    policies: PremiumPolicyLike[],
    now: Date = new Date()
): PremiumFootprint {
    const { policies: inForce, unknownDurationCount } = selectPremiumBearingPolicies(policies, now)

    const priced = inForce.filter(hasRecordedPremium)
    const unknownPremiumCount = inForce.length - priced.length

    // Only one currency may be added up.
    //
    // `premiumCurrency` comes from the document, so a policy written in sterling
    // or francs is representable — and the detail page renders it correctly, in
    // its own currency. The total then added those figures to the euro ones and
    // labelled the sum "€". Mixing currencies without conversion produces a
    // number that is simply wrong, and nothing on screen said so.
    //
    // Only usable prices vote. An unpriced contract must not displace a
    // known amount or count as both missing and in a different currency.
    // The majority currency wins. Anything else is left
    // out and counted, exactly as a missing premium or an unreadable term
    // already is — the file's existing discipline is to say what the figure
    // leaves out rather than quietly absorb it.
    const byCurrency = new Map<string, number>()
    for (const policy of priced) byCurrency.set(premiumCurrencyOf(policy), (byCurrency.get(premiumCurrencyOf(policy)) ?? 0) + 1)
    const currency =
        [...byCurrency.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? 'EUR'
    const counted = priced.filter((policy) => premiumCurrencyOf(policy) === currency)

    return {
        total: counted.reduce((sum, policy) => sum + premiumOf(policy), 0),
        countedPolicies: counted.length + unknownPremiumCount,
        currency,
        otherCurrencyCount: priced.length - counted.length,
        unknownDurationCount,
        unknownPremiumCount,
    }
}

export function calculatePremiumFootprint(policies: PremiumPolicyLike[], now: Date = new Date()): number {
    return calculatePremiumFootprintDetailed(policies, now).total
}
