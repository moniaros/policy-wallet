import { MONTHLY_EUR_CENTS } from "./plan"

export const windows = [7, 15, 30, 60, 90] as const
export type Horizon = typeof windows[number]
export function renewalWindow(raw: unknown) {
    return windows.find(days => String(days) === raw)
}

// These are term premiums on existing policies. No forecasts, currency conversions or commissions.
export type ExpirySummary = {
    days: Horizon
    count: number
    priced: number
    cents: number
    leading: { insurer: string; cents: number }[]
}

export function expiryTotals() {
    const rows = windows.map(days => ({
        days, count: 0, priced: 0, cents: 0, byInsurer: new Map<string, number>(),
    }))
    return {
        add(daysLeft: number | null, cents: number | null, insurer: string) {
            if (daysLeft === null || daysLeft < 0 || !Number.isInteger(daysLeft)) return
            for (const row of rows) {
                if (daysLeft > row.days) continue
                row.count++
                if (cents === null || !Number.isSafeInteger(cents) || cents <= 0) continue
                row.cents += cents
                row.priced++
                if (insurer) row.byInsurer.set(insurer, (row.byInsurer.get(insurer) ?? 0) + cents)
            }
        },
        results(): ExpirySummary[] {
            return rows.map(({ byInsurer, ...row }) => ({
                ...row,
                leading: [...byInsurer].map(([insurer, cents]) => ({ insurer, cents }))
                    .sort((a, b) => b.cents - a.cents || a.insurer.localeCompare(b.insurer, "el")).slice(0, 3),
            }))
        },
    }
}

// One decimal separator. Grouped/malformed values are ambiguous between Greek and English.
function hundredths(value: string) {
    const match = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(value.trim())
    return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null
}

export function breakEvenMinutes(hourly: string) {
    const rate = hundredths(hourly)
    return rate && rate <= 1_000_000 ? Math.ceil(MONTHLY_EUR_CENTS * 60 / rate) : null
}

export function retentionScenario(cents: number, current: string, goal: string) {
    const a = hundredths(current)
    const b = hundredths(goal)
    if (!Number.isSafeInteger(cents) || cents <= 0 || a === null || b === null || a > 10000 || b > 10000) return null
    const base = Math.round(cents * a / 10000)
    const target = Math.round(cents * b / 10000)
    return { base, target, difference: target - base }
}
