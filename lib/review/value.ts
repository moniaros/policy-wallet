import { matchesUsage, matchesUseLog, receiptIdentity } from "./receipts"
import { confirmed } from "./rules"
import type { Overview } from "./service"

export function comparisonPeriods(today: string, period?: string) {
    const year = Number(today.slice(0, 4))
    if (period === "month") {
        const previous = new Date(Date.UTC(year, Number(today.slice(5, 7)) - 2, 1))
        return [today.slice(0, 7), previous.toISOString().slice(0, 7)]
    }
    const selected = period === "last" ? year - 1 : year
    return [String(selected), String(selected - 1)]
}

export function periodLedger(
    v: Overview,
    invoices: { date: string; currency: string; cents: number }[],
    prefix: string,
    checkups: { policyKey: string; year: number }[] = [],
) {
    const data = v.records.flatMap((r) => {
        const d = r.details
        if (!("date" in d) || !d.date.startsWith(prefix)) return []
        if (d.kind === "receipt") {
            const b = v.benefits.find((b) => b.item.id === d.item && b.item.policyId === r.policyId)
            if (!b && v.active.some((p) => p.id === r.policyId)) return []
            if (b && receiptIdentity(b, v.today).period === d.period) {
                if (!matchesUsage(b, r, d)) return []
            } else if (/^\d{4}$/.test(d.period)) {
                if (!checkups.some((c) => c.policyKey === r.policyId && c.year === Number(d.period)))
                    return []
            } else {
                // A cleared period must not reappear after rollover or expiry.
                const use = v.uses.find((u) => u.itemKey === d.item && u.periodKey === d.period)
                if (!matchesUseLog(use, r, d)) return []
            }
        }
        return [d]
    })
    return {
        paid: data.flatMap((d) => (d.kind === "paid" ? [d] : [])),
        usedValue: data.flatMap((d) =>
            d.kind === "receipt" && d.cents != null ? [{ cents: d.cents, currency: d.currency }] : [],
        ),
        confirmed: data.flatMap((d) =>
            d.kind === "renewal" && confirmed(d) != null
                ? [{ cents: confirmed(d)!, currency: d.currency }]
                : [],
        ),
        reported: data.flatMap((d) =>
            d.kind === "renewal" && d.cents != null && !confirmed(d)
                ? [{ cents: d.cents, currency: d.currency }]
                : [],
        ),
        subscription: invoices.filter((i) => i.date.startsWith(prefix)),
    }
}
