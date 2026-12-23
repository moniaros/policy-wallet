import { formatCurrency } from "@/lib/i18n/format"

const currencies = new Set(Intl.supportedValuesOf("currency"))
type Price = { premiumCurrency: string | null; premiumAmount: unknown }
export type PremiumTotals = { currency: string; amount: number }[]

export function currencyOf(price: Price) {
    const code = price.premiumCurrency?.trim().toUpperCase()
    return code && currencies.has(code) ? code : null
}

export function premiumTotals(prices: Price[]): PremiumTotals {
    const totals = new Map<string, number>()
    for (const price of prices) {
        const currency = currencyOf(price)
        const amount = Number(price.premiumAmount)
        if (!currency || !Number.isFinite(amount) || amount <= 0) continue
        totals.set(currency, (totals.get(currency) ?? 0) + amount)
    }
    return Array.from(totals, ([currency, amount]) => ({ currency, amount }))
        .sort((a,b) => a.currency.localeCompare(b.currency))
}

export function formatTotals(totals: PremiumTotals, language: "el" | "en") {
    return totals.map(({ currency, amount }) => formatCurrency(amount, language, { currency, decimals: 2 })).join(" · ") || "—"
}

/** For a stat tile: no cents from a thousand up, so the amount keeps to one line on a phone. */
export function formatTotalsCompact(totals: PremiumTotals, language: "el" | "en") {
    return totals.map(({ currency, amount }) =>
        formatCurrency(amount, language, { currency, decimals: Math.abs(amount) >= 1_000 ? 0 : 2 })).join(" · ") || "—"
}
