/**
 * What an asset may say about its own cover — DATED FACTS ONLY.
 *
 * A group of policies has no lifecycle of its own (ASSET-REFRAME-SPEC §2,
 * amended by H-018): one expired policy on a car with two live ones must not
 * make the car "live", and must not make it "expired" either. What the group
 * MAY do is state a dated fact about its members with the denominator visible —
 * «Σε ισχύ έως 14/3 · 2 από 3 ασφαλιστήρια» — while every policy inside keeps
 * its own status and its own link.
 *
 * ABSENCE IS NOT REASSURANCE, and the row is never greener than its policies.
 * The statement «Σε ισχύ έως …» is made ONLY from a policy whose own pill says
 * so: lifecycle `active` or `expiring_soon`, on an end date that was read.
 * Everything else is counted and SAID beside the statement, never folded in:
 *
 *  - `action_needed` — the extraction failed, needs review, or left a
 *    placeholder identity. It is "in force" for the premium total, but its own
 *    row is amber, and its end date may be the ingestion default. The first
 *    version of this file admitted it through `isInForceKey` and turned a car
 *    green on a document nobody had read (REVIEW.md C1). It never makes the
 *    statement; when it is all an asset has, the asset says "needs review";
 *  - an end date that was not read, a document still being read, a document
 *    never analysed;
 *  - a policy that ends sooner than the date the statement quotes.
 *
 * The inputs are the per-policy results the page already resolved
 * (`getPolicyStatusView` / `resolvePolicyLifecycle`), once, on the server.
 * Nothing is recomputed from a raw date here, and nothing about gaps, severity,
 * score or recommendations is read: an asset's status is a calendar fact, and
 * tests/unit/asset-status-reads-dates-only.test.ts keeps it one.
 */
import type { PolicyStatusKey, StatusTone } from '@/lib/wallet/policy-status-view'

export type AssetStatusKey = 'in_force' | 'expiring' | 'needs_review' | 'expired' | 'unknown'

/** One member policy, exactly as its own row resolves it. */
export interface AssetMemberStatus {
    key: PolicyStatusKey
    endDate: Date | string | null
    daysUntilExpiry: number | null
    /** False when the document was never analysed. Omitted = not known, and nothing is said. */
    analysed?: boolean
}

export interface AssetStatus {
    key: AssetStatusKey
    /**
     * The date the statement is about. `in_force` / `expiring`: the latest end
     * date among the policies that make the statement — when the last of that
     * cover ends. `expired`: the latest end date among EXPIRED policies, and
     * only when every policy that ended did expire — a cancelled policy carries
     * its SCHEDULED end date, which may be in the future and is not when it
     * ended, so one cancelled policy leaves the statement undated.
     * `needs_review` / `unknown`: null.
     */
    date: Date | null
    /** `expiring` only: whole days until `date`, as the policy's own row counts them. */
    daysUntil: number | null
    /**
     * `in_force` / `expiring`: the EARLIEST end date among the policies that
     * make the statement — when the next of that cover ends. Not shown; it is
     * what a list orders by, so the row whose cover ends next comes first.
     */
    nextEnd: Date | null
    /** How many policies the statement is true of — the numerator. */
    statedOf: number
    /** Every policy of the asset — the denominator. */
    total: number
    /**
     * `in_force` only: policies that make the statement but end inside the
     * expiry window, while a later one keeps the asset covered.
     */
    endingSoon: number
    /**
     * `expiring` only: policies that end BEFORE the date the statement quotes.
     * «Λήγει σε 25 ημέρες» must not hide one that ends in 5.
     */
    endingSooner: number
    /** Policies whose record needs review (`action_needed`). Never part of the statement. */
    needsReview: number
    /** Policies with no readable end date. Never part of the statement. */
    unreadableEnd: number
    /** Policies still being read. */
    analysing: number
    /** Policies whose document was never analysed (and is not being read now). */
    notAnalysed: number
}

/** Same vocabulary and tones as a single policy's pill, so one page never uses two palettes. */
export const ASSET_STATUS_TONE: Readonly<Record<AssetStatusKey, StatusTone>> = {
    in_force: 'positive',
    expiring: 'critical',
    needs_review: 'warning',
    expired: 'warning',
    unknown: 'neutral',
}

/**
 * The per-policy states that may make an asset's statement: the two whose own
 * pill says the policy is in force. Deliberately NOT `IN_FORCE_KEYS`, which
 * also holds `action_needed` (right for a premium total, wrong for a claim
 * about cover — see the file header).
 */
const MAKES_THE_STATEMENT: ReadonlySet<PolicyStatusKey> = new Set<PolicyStatusKey>(['active', 'expiring_soon'])

function toDate(value: Date | string | null): Date | null {
    if (!value) return null
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}

function latest(dates: Array<Date | null>): Date | null {
    let max: Date | null = null
    for (const date of dates) {
        if (date && (!max || date.getTime() > max.getTime())) max = date
    }
    return max
}

export function resolveAssetStatus(members: readonly AssetMemberStatus[]): AssetStatus {
    const total = members.length
    const counts = {
        needsReview: members.filter((m) => m.key === 'action_needed').length,
        unreadableEnd: members.filter((m) => m.key === 'unknown_duration').length,
        analysing: members.filter((m) => m.key === 'analyzing').length,
        notAnalysed: members.filter((m) => m.analysed === false && m.key !== 'analyzing').length,
    }
    const none = { date: null, daysUntil: null, nextEnd: null, endingSoon: 0, endingSooner: 0 }

    // In force by the policy's OWN pill, on a date that was actually read. The
    // statement quotes a date, so it needs one.
    const stating = members
        .map((m) => ({ ...m, end: toDate(m.endDate) }))
        .filter((m) => MAKES_THE_STATEMENT.has(m.key) && m.end !== null && m.daysUntilExpiry !== null)

    if (stating.length > 0) {
        const last = stating.reduce((a, b) => (b.end!.getTime() > a.end!.getTime() ? b : a))
        const nextEnd = stating.reduce((a, b) => (b.end!.getTime() < a.end!.getTime() ? b : a)).end
        // The expiry window is the policy row's own («expiring_soon»), not a
        // second threshold: if the LAST policy to end is already inside it,
        // every other one is too.
        if (last.key === 'expiring_soon') {
            return {
                ...none, ...counts, key: 'expiring', total, nextEnd,
                date: last.end, daysUntil: last.daysUntilExpiry, statedOf: stating.length,
                endingSooner: stating.filter((m) => m.daysUntilExpiry! < last.daysUntilExpiry!).length,
            }
        }
        return {
            ...none, ...counts, key: 'in_force', total, nextEnd,
            date: last.end, statedOf: stating.length,
            endingSoon: stating.filter((m) => m.key === 'expiring_soon').length,
        }
    }

    // Nothing makes the statement. A record that needs review is the next most
    // useful thing to say — the cover may well exist, and the reader can act.
    if (counts.needsReview > 0) {
        return { ...none, ...counts, key: 'needs_review', total, statedOf: counts.needsReview }
    }

    const ended = members.filter((m) => m.key === 'expired' || m.key === 'cancelled')
    if (ended.length > 0) {
        // «Έληξε στις …» is only true when every policy that ended EXPIRED.
        // `resolvePolicyLifecycle` returns a cancelled policy with the end date
        // it was scheduled to run to; quoting that would say «Έληξε στις» a
        // date that may not have come yet.
        const allExpired = ended.every((m) => m.key === 'expired')
        return {
            ...none, ...counts, key: 'expired', total, statedOf: ended.length,
            date: allExpired ? latest(ended.map((m) => toDate(m.endDate))) : null,
        }
    }

    // Every policy is unread or still being read. Say that, not "in force".
    return { ...none, ...counts, key: 'unknown', total, statedOf: total }
}
