import { upcomingPolicyLabel } from "@/lib/i18n/upcoming-policy"
import type { Policy } from '@prisma/client'
import { parseDocumentDate } from '@/lib/dates/document-date'
import { needsScheduleReview, isPlaceholderInsurerName, isPlaceholderPolicyNumber } from '@/lib/wallet/policy-identity'

/**
 * Policy.status values that are NOT a live policy the owner actually holds:
 * soft-deleted, still extracting, or cancelled. Everything else — 'active',
 * 'expiring_soon', 'action_needed', 'incomplete' — is a real policy in force.
 *
 * Use in a Prisma where as `status: { notIn: [...NON_LIVE_POLICY_STATUSES] }`
 * anywhere the question is "does this owner have this policy". Requiring exactly
 * `status: "active"` instead is a recurring bug: the stored status is an
 * ingestion state nothing recomputes, so 'active' silently excludes in-force
 * policies stored under the other live states — a policy marked "expiring_soon"
 * was dropped from the renewal reminders, the weekly digest, and the churn
 * win-back count until this single list replaced three hand-copied ones.
 */
export const NON_LIVE_POLICY_STATUSES = ['deleted', 'analyzing', 'cancelled'] as const

/**
 * The product operates in Greece and lib/i18n/format.ts already settled that
 * "dates are meaningful in Athens time" — but only for DISPLAY. The lifecycle
 * verdict was computed from raw UTC instants, so between 21:00 and midnight UTC
 * (the Athens offset) a policy whose cover ended yesterday in the customer's own
 * calendar still resolved to daysUntilExpiry = 0, i.e. "expiring soon" rather
 * than "expired". Every night, for two to three hours, the product told a
 * policyholder they were still covered when they were not — and
 * isPolicyCoverageActive shares this resolution, so gap detection and the
 * protection score counted the lapsed policy as protection too.
 *
 * Expiry is a calendar fact, not an instant: compare Athens calendar days.
 */
const APP_TIME_ZONE = 'Europe/Athens'

/**
 * Whole days from `now` to `end`, counted on the Athens calendar.
 *
 * Exported because four call sites had each rolled their own UTC millisecond
 * version, which is how they drifted apart. Anything answering "how many days
 * until this DATE" belongs here; measuring elapsed duration ("how long since
 * they last replied") legitimately does not.
 */
export function calendarDaysUntil(end: Date, now: Date): number {
    const dayNumber = (d: Date) => {
        // en-CA renders as YYYY-MM-DD, so the parts sort and parse directly.
        const [y, m, day] = new Intl.DateTimeFormat('en-CA', {
            timeZone: APP_TIME_ZONE,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        })
            .format(d)
            .split('-')
            .map(Number)
        return Date.UTC(y, m - 1, day) / 86_400_000
    }
    return dayNumber(end) - dayNumber(now)
}

/**
 * The instant the current Athens day began — the boundary a database query has
 * to use when it wants "before today", since Prisma cannot call
 * `calendarDaysUntil` inside a `where`.
 *
 * `{ lt: now }` is not that boundary. Policy end dates are stored at midnight
 * UTC, which is 03:00 Athens, so a plain `lt: now` treats a policy as past from
 * three hours into the very day it still covers you.
 */
export function startOfAthensDay(now: Date): Date {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: APP_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now)
    // Midnight on that Athens date, expressed as the UTC instant it occurred.
    // Offset is read back from the zone so DST is handled without a table.
    const guess = new Date(`${parts}T00:00:00Z`)
    const offsetMs = guess.getTime() - new Date(
        new Intl.DateTimeFormat('sv-SE', {
            timeZone: APP_TIME_ZONE,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false,
        }).format(guess).replace(' ', 'T') + 'Z'
    ).getTime()
    return new Date(guess.getTime() + offsetMs)
}

/**
 * The instant the current Athens MONTH began — the boundary a monthly usage
 * meter has to use.
 *
 * `new Date(); setDate(1); setHours(0,0,0,0)` is midnight in the runtime zone,
 * UTC on Vercel, so a monthly allowance rolled over at 03:00 Athens on the 1st.
 * On the last evening of a month a user who had spent their quota was still
 * blocked past midnight; on the 1st, calls made before 03:00 counted against the
 * month that had already ended.
 */
export function startOfAthensMonth(now: Date): Date {
    const [y, m] = new Intl.DateTimeFormat('en-CA', {
        timeZone: APP_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    })
        .format(now)
        .split('-')
        .map(Number)
    // Midday on the 1st is safely inside the month in any offset; take the day
    // boundary from there.
    return startOfAthensDay(new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)))
}

/** The last instant of the current Athens day — the closed end of a day range. */
export function endOfAthensDay(now: Date): Date {
    return new Date(startOfAthensDay(now).getTime() + 86_400_000 - 1)
}

/**
 * The day of the week in Athens, 0 = Sunday, as `Date#getDay` would give it for
 * the reader rather than for the server.
 *
 * A weekly job asking `now.getDay() !== 1` is asking whether it is Monday in the
 * RUNTIME zone. Between 21:00 UTC Sunday and midnight it is already Monday in
 * Athens and the answer is no; between 21:00 UTC Monday and midnight it is
 * Tuesday in Athens and the answer is yes.
 */
export function athensWeekday(now: Date): number {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: APP_TIME_ZONE, weekday: 'short' }).format(now)
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name)
}

export type PolicyStatus =
    | 'upcoming'
    | 'active'
    | 'expiring_soon'
    | 'expired'
    | 'unknown_duration'
    | 'action_needed'
    | 'cancelled'

export interface PolicyWithStatus extends Policy {
    calculatedStatus: PolicyStatus
    daysUntilExpiry: number
}

export interface PolicyLifecycle {
    status: PolicyStatus
    /** Resolved from the extracted document envelope first, DB column second. */
    endDate: Date | null
    /** null when no trustworthy end date exists — never a fabricated countdown. */
    daysUntilExpiry: number | null
}

/**
 * The single source of truth for a policy's lifecycle state, computed from
 * the REAL end date. The extracted envelope value wins over the DB column:
 * the column may hold the upload-day placeholder when the extracted string
 * failed to parse historically, so an envelope value that exists but cannot
 * be parsed means "unknown duration" — it must never fall back to a
 * placeholder and show as ΕΝΕΡΓΟ with a fabricated countdown.
 */
export function resolvePolicyLifecycle(policy: {
    status?: string | null
    policyNumber?: string | null
    insurerName?: string | null
    startDate?: Date | string | null
    endDate?: Date | string | null
    acordData?: unknown
}, now: Date = new Date()): PolicyLifecycle {
    if (needsScheduleReview(policy)) return { status: 'action_needed', endDate: null, daysUntilExpiry: null }
    const envelope = ((policy.acordData as Record<string, unknown>)?.policy ?? {}) as Record<string, unknown>
    const envelopeRaw = String(envelope.expirationDate ?? '').trim()

    // Renewal re-uploads supersede the originally extracted expiration.
    const history = (policy.acordData as Record<string, unknown>)?.renewalHistory
    const latestRenewalEnd = Array.isArray(history)
        ? history
            .map((entry) => parseDocumentDate((entry as Record<string, unknown>)?.endDate))
            .filter((d): d is Date => Boolean(d))
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null
        : null

    // A user correction belongs to this term only. A later renewal supersedes
    // it without rewriting the uploaded document or the historical schedule.
    const correction = (policy.acordData as { dateCorrection?: { end?: string; renewalCount?: number } } | null)?.dateCorrection
    const corrected = correction && correction.renewalCount === (Array.isArray(history) ? history.length : 0)
        && parseDocumentDate(correction.end)?.getTime() === parseDocumentDate(policy.endDate)?.getTime()
        ? parseDocumentDate(correction.end) : null
    const endDate =
        corrected ?? latestRenewalEnd ??
        (envelopeRaw ? parseDocumentDate(envelopeRaw) : parseDocumentDate(policy.endDate ?? null))

    const daysUntilExpiry = endDate ? calendarDaysUntil(endDate, now) : null

    const stored = String(policy.status || '').toLowerCase()
    if (stored === 'cancelled') return { status: 'cancelled', endDate, daysUntilExpiry }

    const start = parseDocumentDate(policy.startDate ?? null)
    if (start && calendarDaysUntil(start, now) > 0) return { status: 'upcoming', endDate, daysUntilExpiry }
    if (daysUntilExpiry === null) return { status: 'unknown_duration', endDate: null, daysUntilExpiry: null }
    if (daysUntilExpiry < 0) return { status: 'expired', endDate, daysUntilExpiry }
    if (daysUntilExpiry <= 30) return { status: 'expiring_soon', endDate, daysUntilExpiry }
    // A placeholder identity (the extractor's own sentinels) is MISSING identity. The wallet scrubbed
    // them before resolving and the agent's service did not, so one policy was «action needed» to its
    // owner and «active» to their agent (PW-BRIDGE-01 A-20b). The identity module owns the literals.
    if (!policy.policyNumber || !policy.insurerName || isPlaceholderPolicyNumber(policy.policyNumber) || isPlaceholderInsurerName(policy.insurerName)) {
        return { status: 'action_needed', endDate, daysUntilExpiry }
    }
    return { status: 'active', endDate, daysUntilExpiry }
}

/**
 * Calculate the status of a policy based on its dates and current status
 */
export function calculatePolicyStatus(policy: Policy): PolicyStatus {
    return resolvePolicyLifecycle(policy).status
}

type CoverageInput = Parameters<typeof resolvePolicyLifecycle>[0]

/**
 * Does this policy provide coverage RIGHT NOW?
 *
 * The one question every coverage inference must ask before treating a policy
 * as protection (gap detection, protection score, branch tiles, premium
 * footprint). An EXPIRED policy is not coverage — reading the stale stored
 * `status` string (which nothing recomputes as time passes) told a user with
 * a health policy that lapsed in May 2025 that they were insured.
 *
 * A policy still being analyzed, or cancelled, is not coverage either. A
 * policy whose end date could not be parsed IS counted (it exists and was
 * bought; the «Άγνωστη διάρκεια» state is surfaced loudly elsewhere and the
 * review screen demands the date) — we refuse to invent an expiry we cannot
 * read, in either direction.
 */
export function isPolicyCoverageActive(policy: CoverageInput, now: Date = new Date()): boolean {
    const stored = String(policy.status || '').toLowerCase()
    if (stored === 'analyzing' || stored === 'cancelled') return false

    // `now` is injectable so the day-boundary behaviour can be asserted; without
    // it "is this person covered right now?" could only be tested at whatever
    // instant the suite happened to run.
    const { status } = resolvePolicyLifecycle(policy, now)
    return status !== 'upcoming' && status !== 'expired' && status !== 'cancelled'
}

/**
 * The value to persist into Policy.coverageEndDate — the resolved real end
 * date (renewal history → extracted envelope → endDate column). NULL means the
 * expiry is unreadable/absent ("unknown duration"), which counts as coverage.
 * Call this wherever a policy's acordData / endDate is written.
 */
export function resolveCoverageEndDate(policy: CoverageInput): Date | null {
    return resolvePolicyLifecycle(policy).endDate
}

/**
 * Coverage check from the DENORMALIZED column — equivalent to
 * isPolicyCoverageActive but without needing acordData. Use when a row was
 * loaded with `coverageEndDate` (not the heavy acordData JSON).
 */
export function isCoveredByEndDate(
    policy: { status?: string | null; startDate?: Date | null; coverageEndDate?: Date | null },
    now: Date = new Date()
): boolean {
    const stored = String(policy.status || '').toLowerCase()
    if (stored === 'analyzing' || stored === 'cancelled') return false
    if (policy.startDate && calendarDaysUntil(policy.startDate, now) > 0) return false
    // Unknown/absent expiry counts as coverage (mirrors isPolicyCoverageActive).
    if (policy.coverageEndDate == null) return true
    return calendarDaysUntil(policy.coverageEndDate, now) >= 0
}

/**
 * Prisma `where` fragment selecting policies that provide coverage right now,
 * using the denormalized column — so counts run in the DB. Mirrors
 * isPolicyCoverageActive: exclude analyzing/cancelled/deleted; a null
 * coverageEndDate (unknown duration) counts as coverage.
 */
export function coveredPolicyWhere(now: Date = new Date()) {
    const today = startOfAthensDay(now)
    // 36 hours after local midnight is safely inside tomorrow even across DST.
    const tomorrow = startOfAthensDay(new Date(today.getTime() + 36 * 3600000))
    return {
        startDate: { lt: tomorrow },
        status: { notIn: ['analyzing', 'cancelled', 'deleted'] },
        OR: [{ coverageEndDate: null }, { coverageEndDate: { gte: today } }],
    }
}

/**
 * Prisma `where` fragment for "coverage ends between `from` and `to`" (or on
 * or after `from` when `to` is omitted — the "still in force" window), on the
 * DENORMALIZED resolved date. The raw `endDate` column decides only while
 * `coverageEndDate` is NULL (never backfilled, or genuinely unknown) — the
 * same order the resolver itself falls back in, so a write path that forgets
 * the column degrades to the old behaviour rather than to silence.
 *
 * Coarse admission ONLY. A renewed policy whose column still holds the old
 * period is admitted by the raw arm and must be rejected in memory: callers
 * re-filter with `resolvePolicyLifecycle(policy, now).daysUntilExpiry`, which
 * is also the only place the count may come from (PW-BRIDGE-01 C-01 / C-02).
 */
export function expiryWindowWhere(from: Date, to?: Date) {
    const bounds = to ? { gte: from, lte: to } : { gte: from }
    return {
        OR: [
            { coverageEndDate: bounds },
            { coverageEndDate: null, endDate: bounds },
        ],
    }
}

/**
 * Lifecycle-derived status for display/grouping. Preserves the transient
 * 'analyzing' state; everything else comes from the real end date.
 */
export function effectivePolicyStatus(policy: CoverageInput, now: Date = new Date()): string {
    const stored = String(policy.status || '').toLowerCase()
    if (stored === 'analyzing') return 'analyzing'
    return resolvePolicyLifecycle(policy, now).status
}

/**
 * Status as the gap engine's rules expect it: 'active' means "counts as
 * coverage" (an expiring-soon policy still protects you today), anything
 * else is the honest lifecycle state.
 */
export function coverageEngineStatus(policy: CoverageInput, now: Date = new Date()): string {
    return isPolicyCoverageActive(policy, now) ? 'active' : effectivePolicyStatus(policy, now)
}

/**
 * Calculate days until expiry
 */
export function getDaysUntilExpiry(endDate: Date, now: Date = new Date()): number {
    if (!endDate) return 0
    // Same Athens-calendar rule as resolvePolicyLifecycle. Leaving this on UTC
    // milliseconds while the status moved to calendar days would let one page
    // show "Expired" next to a days-left of 0 — the two answers coming from two
    // different clocks.
    return calendarDaysUntil(new Date(endDate), now)
}

/**
 * Get status label for display
 */
export function getStatusLabel(status: PolicyStatus, language: 'el' | 'en' = 'el'): string {
    if (status === 'upcoming') return upcomingPolicyLabel[language]
    const labels = {
        // Neuter throughout: the subject is «το ασφαλιστήριο». This map had
        // 'Ενεργή' and 'Ακυρωμένη' (feminine) sitting beside 'Ληγμένο' (neuter),
        // so one policy's status changed gender between the wallet list and its
        // own detail page. Sentence case, matching t.policyStatus word-for-word —
        // a test pins the two together.
        el: {
            active: 'Ενεργό',
            expiring_soon: 'Λήγει σύντομα',
            expired: 'Ληγμένο',
            unknown_duration: 'Άγνωστη διάρκεια',
            action_needed: 'Απαιτείται ενέργεια',
            cancelled: 'Ακυρωμένο',
        },
        en: {
            active: 'Active',
            expiring_soon: 'Expiring Soon',
            expired: 'Expired',
            unknown_duration: 'Unknown duration',
            action_needed: 'Action Needed',
            cancelled: 'Cancelled',
        },
    }

    return labels[language][status]
}

/**
 * Get status color for UI
 */
/**
 * Status chip colours for a surface that is ALWAYS dark, regardless of theme.
 *
 * `getStatusColor` below returns light/dark PAIRS, which is right for a themed
 * page surface (`pw-card`, `bg-white dark:bg-neutral-800`). PolicyHero is not
 * one of those: it is a deliberately dark hero (`bg-[#111111]`, `text-white`,
 * `border-white/15`) in BOTH themes. Feeding it the paired palette put a
 * `bg-green-50` / `text-green-700` chip — styling meant for a white page — onto
 * a black slab whenever the app was in light mode.
 *
 * These values follow the on-dark chip idiom the hero already uses for its
 * renewal and gap badges, so every chip in that hero now matches.
 */
export function getStatusColorOnDark(status: PolicyStatus): {
    bg: string
    text: string
    border: string
} {
    const colors = {
        upcoming: { bg: 'bg-blue-50 dark:bg-blue-950', text: 'text-blue-800 dark:text-blue-200', border: 'border-blue-200 dark:border-blue-800' },
        active: { bg: 'bg-mint/15', text: 'text-mint', border: 'border-mint/35' },
        expiring_soon: { bg: 'bg-amber-100/10', text: 'text-amber-200', border: 'border-amber-300/60' },
        // Expired is a fact of the calendar, not an alarm — amber, not red.
        expired: { bg: 'bg-amber-100/15', text: 'text-amber-200', border: 'border-amber-300/50' },
        unknown_duration: { bg: 'bg-white/10', text: 'text-white/80', border: 'border-white/25' },
        action_needed: { bg: 'bg-orange-100/10', text: 'text-orange-200', border: 'border-orange-300/60' },
        cancelled: { bg: 'bg-white/5', text: 'text-white/65', border: 'border-white/15' },
    }
    return colors[status] ?? colors.unknown_duration
}

export function getStatusColor(status: PolicyStatus): {
    bg: string
    text: string
    border: string
} {
    const colors = {
        upcoming: { bg: 'bg-blue-50 dark:bg-blue-950', text: 'text-blue-800 dark:text-blue-200', border: 'border-blue-200 dark:border-blue-800' },
        active: {
            bg: 'bg-green-50 dark:bg-green-900/20',
            text: 'text-green-700 dark:text-green-400',
            border: 'border-green-200 dark:border-green-800',
        },
        expiring_soon: {
            bg: 'bg-amber-50 dark:bg-amber-900/20',
            text: 'text-amber-700 dark:text-amber-400',
            border: 'border-amber-200 dark:border-amber-800',
        },
        // Expired is a fact of the calendar, not an alarm: amber, not red,
        // and clearly distinct from the green active badge.
        expired: {
            bg: 'bg-amber-100 dark:bg-amber-900/30',
            text: 'text-amber-800 dark:text-amber-300',
            border: 'border-amber-300 dark:border-amber-700',
        },
        unknown_duration: {
            bg: 'bg-stone-100 dark:bg-stone-800/40',
            text: 'text-stone-700 dark:text-stone-300',
            border: 'border-stone-300 dark:border-stone-600',
        },
        action_needed: {
            bg: 'bg-orange-50 dark:bg-orange-900/20',
            text: 'text-orange-700 dark:text-orange-400',
            border: 'border-orange-200 dark:border-orange-800',
        },
        cancelled: {
            bg: 'bg-stone-50 dark:bg-stone-900/20',
            text: 'text-stone-700 dark:text-stone-400',
            border: 'border-stone-200 dark:border-stone-800',
        },
    }

    return colors[status]
}

/**
 * Calculate portfolio summary statistics
 */
export interface PortfolioSummary {
    totalPolicies: number
    activeCount: number
    expiringSoonCount: number
    expiredCount: number
    actionNeededCount: number
    cancelledCount: number
    totalPremium: number
    upcomingRenewals: Array<{
        policyId: string
        policyNumber: string
        insurerName: string
        lineOfBusiness: string
        daysUntilExpiry: number
    }>
}

export function calculatePortfolioSummary(policies: Policy[]): PortfolioSummary {
    const summary: PortfolioSummary = {
        totalPolicies: policies.length,
        activeCount: 0,
        expiringSoonCount: 0,
        expiredCount: 0,
        actionNeededCount: 0,
        cancelledCount: 0,
        totalPremium: 0,
        upcomingRenewals: [],
    }

    policies.forEach((policy) => {
        const { status, daysUntilExpiry } = resolvePolicyLifecycle(policy)

        // Count by status
        switch (status) {
            case 'active':
                summary.activeCount++
                break
            case 'expiring_soon':
                summary.expiringSoonCount++
                summary.upcomingRenewals.push({
                    policyId: policy.id,
                    policyNumber: policy.policyNumber,
                    insurerName: policy.insurerName,
                    lineOfBusiness: policy.lineOfBusiness,
                    daysUntilExpiry: daysUntilExpiry ?? 0,
                })
                break
            case 'expired':
                summary.expiredCount++
                break
            case 'unknown_duration':
            case 'action_needed':
                summary.actionNeededCount++
                break
            case 'cancelled':
                summary.cancelledCount++
                break
        }

        // Sum premiums (only for active and expiring soon)
        if ((status === 'active' || status === 'expiring_soon') && policy.premiumAmount) {
            summary.totalPremium += Number(policy.premiumAmount)
        }
    })

    // Sort upcoming renewals by days until expiry
    summary.upcomingRenewals.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry)

    return summary
}
