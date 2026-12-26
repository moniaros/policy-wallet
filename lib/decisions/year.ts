/**
 * The twelve months ahead as one bill: what falls due, when, and which renewal
 * still waits for a decision.
 *
 * A premium is the last one the policy states, repeated on the day the term ends.
 * It is what the year costs if nothing changes, and the page says so. A policy
 * without a price or an end date is counted apart, never as zero.
 *
 * Pure.
 */
export interface YearPolicy {
    id: string
    title: string
    /** Athens calendar days. */
    start: string | null
    end: string | null
    premium: number | null
    currency: string
}

export interface YearPayment { policyId: string; title: string; day: string; amount: number | null; currency: string; first: boolean }
export interface YearMonth { month: string; payments: YearPayment[]; total: number }
export interface InsuranceYear {
    currency: string
    months: YearMonth[]
    total: number
    perMonth: number
    heaviest: string | null
    /** Renewals counted without an amount. */
    unpriced: number
    /** Renewals in another currency, listed but not added. */
    otherCurrency: number
    /** Policies without a usable end date. */
    undated: YearPolicy[]
}

const DAY = 86_400_000
const iso = (time: number) => new Date(time).toISOString().slice(0, 10)

export function addMonths(day: string, months: number): string {
    const [y, m, d] = day.split("-").map(Number)
    const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
    return iso(Date.UTC(y, m - 1 + months, Math.min(d, last)))
}

/** Whole months of a term: 365 days is 12, a half-year car policy is 6. Null when it is neither. */
export function termMonths(start: string | null, end: string | null): number | null {
    if (!start || !end) return null
    const days = (Date.parse(end) - Date.parse(start)) / DAY
    const months = Math.round(days / 30.4375)
    return months >= 1 && Math.abs(days - months * 30.4375) <= 4 ? months : null
}

export function insuranceYear(policies: readonly YearPolicy[], today: string): InsuranceYear {
    const horizon = addMonths(today, 12)
    const currencies = policies.filter((p) => p.premium !== null).map((p) => p.currency)
    const currency = [...new Set(currencies)].sort((a, b) =>
        currencies.filter((c) => c === b).length - currencies.filter((c) => c === a).length || a.localeCompare(b))[0] ?? "EUR"
    const payments = policies.flatMap((p): YearPayment[] => {
        if (!p.end || p.end < today) return []
        const term = termMonths(p.start, p.end)
        const days: string[] = []
        // A term over a year renews once inside the window at most; an unreadable one is not repeated.
        for (let i = 0; i < 12; i++) {
            const day = i === 0 ? p.end : term && term < 12 ? addMonths(p.end, term * i) : null
            if (!day || day >= horizon) break
            days.push(day)
        }
        return days.map((day, i) => ({ policyId: p.id, title: p.title, day, amount: p.premium, currency: p.currency, first: i === 0 }))
    })
    const months = Array.from({ length: 13 }, (_, i) => addMonths(`${today.slice(0, 7)}-01`, i).slice(0, 7)).map((month): YearMonth => {
        const due = payments.filter((p) => p.day.startsWith(month)).sort((a, b) => a.day.localeCompare(b.day))
        return { month, payments: due, total: due.reduce((sum, p) => sum + (p.currency === currency ? (p.amount ?? 0) : 0), 0) }
    })
    // The thirteenth is this month next year: it is only shown when something falls in it.
    if (months[12].payments.length === 0) months.pop()
    const total = Math.round(months.reduce((sum, m) => sum + m.total, 0) * 100) / 100
    const most = Math.max(...months.map((m) => m.total))
    return {
        currency,
        months,
        total,
        perMonth: total / 12,
        heaviest: most > 0 ? months.find((m) => m.total === most)!.month : null,
        unpriced: payments.filter((p) => p.amount === null).length,
        otherCurrency: payments.filter((p) => p.amount !== null && p.currency !== currency).length,
        undated: policies.filter((p) => !p.end),
    }
}
