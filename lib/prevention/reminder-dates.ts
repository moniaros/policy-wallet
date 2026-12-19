import { athensDate } from "@/lib/wellness/nudges"

type Range = { min: string; max: string }
type Period = { start: string; end: string } | null

/** Policy expiry is inclusive. Benefit periods end at the first day of the next period. */
export function benefitWindow(window: Range, expires?: string | null, period?: Period): Range {
    const min = period && period.start > window.min ? period.start : window.min
    let max = expires && expires < window.max ? expires : window.max
    if (period && period.end <= max) {
        const boundary = Date.parse(`${period.end}T00:00:00Z`)
        if (!Number.isFinite(boundary)) return { min, max: "" }
        max = new Date(boundary - 86400000).toISOString().slice(0, 10)
    }
    return { min, max }
}

export function itemDeadline(expires?: string | null, dueOn?: string) {
    return dueOn && (!expires || dueOn < expires) ? dueOn : expires
}

export function throughExpiry(endDate: Date | null) {
    return endDate ? athensDate(endDate) : null
}
