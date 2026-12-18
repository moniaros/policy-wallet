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
) {
    const data = v.records.flatMap((r) => {
        const d = r.details
        if (!("date" in d) || !d.date.startsWith(prefix)) return []
        if (d.kind === "receipt") {
            const b = v.benefits.find((b) => b.item.id === d.item)
            if (
                (!b && v.active.some((p) => p.id === r.policyId)) ||
                (b &&
                    (b.item.period?.key ?? b.item.logPeriod?.key ?? v.today.slice(0, 4)) === d.period &&
                    (b.stale ||
                        b.status !== "used" ||
                        b.item.sourceVersion !== d.source ||
                        (b.usedOn && b.usedOn !== d.date)))
            )
                return []
        }
        return [d]
    })
    return {
        paid: data.flatMap((d) => (d.kind === "paid" ? [d] : [])),
        usedValue: data.flatMap((d) =>
            d.kind === "receipt" && d.cents != null ? [{ cents: d.cents, currency: d.currency }] : [],
        ),
        confirmed: data.flatMap((d) =>
            d.kind === "renewal" && confirmed(d) != null ? [{ cents: confirmed(d)!, currency: d.currency }] : [],
        ),
        reported: data.flatMap((d) =>
            d.kind === "renewal" && d.cents != null && !confirmed(d)
                ? [{ cents: d.cents, currency: d.currency }]
                : [],
        ),
        subscription: invoices.filter((i) => i.date.startsWith(prefix)),
    }
}
