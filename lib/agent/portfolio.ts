import { calendarDaysUntil, startOfAthensMonth } from "@/lib/policy-status"
import { commissionOn, type CommissionRates } from "./commission"
import { MAX_PLAUSIBLE_ANNUAL_PREMIUM } from "./revenue"
import { displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { renewalRate } from "./pipeline-metrics"

type Cycle = { policyEndDate: Date; status: string; outcome: string | null; outcomeAt: Date | null }
export type BookPolicy = {
    id: string
    coverageEndDate: Date | null
    renewals: Cycle[]
}
export type Exposure = BookPolicy & {
    ownerUserId: string
    policyNumber: string
    insurerName: string
    premiumAmount: unknown
    premiumCurrency: string | null
    lineOfBusiness: string
}

export function openDays(p: BookPolicy, now: Date) {
    const end = p.coverageEndDate
    if (!end) return null
    const days = calendarDaysUntil(end, now)
    if (days < 0 || days > 60) return null
    const resolved = p.renewals.some(r => calendarDaysUntil(r.policyEndDate, end) === 0 &&
        (r.outcome || ["completed", "renewed", "cancelled", "lapsed"].includes(r.status)))
    return resolved ? null : days
}

export function portfolioDigest(book: BookPolicy[], followUps: Date[], now: Date) {
    const days = book.map(p => openDays(p, now)).filter(d => d !== null)
    return {
        due: days.length, urgent: days.filter(d => d <= 7).length,
        missing: book.filter(p => !p.coverageEndDate).length,
        followUps: followUps.filter(d => calendarDaysUntil(d, now) <= 7).length,
    }
}

const currencies = new Set(Intl.supportedValuesOf("currency"))
export function revenueProtection(book: Exposure[], rates: CommissionRates, now: Date) {
    const month = startOfAthensMonth(now)
    let renewed = 0, lost = 0, excluded = 0
    const current = new Map<string, Exposure>()
    for (const p of book) {
        for (const r of p.renewals) {
            if (!r.outcomeAt || r.outcomeAt < month || r.outcomeAt > now) continue
            if (r.outcome === "renewed_same_insurer" || r.outcome === "renewed_different_insurer") renewed++
            if (r.outcome === "lapsed" || r.outcome === "cancelled") lost++
        }
        if (!p.coverageEndDate) continue
        const number = displayPolicyNumber(p.policyNumber)?.trim().toLowerCase()
        const key = number ? JSON.stringify([p.ownerUserId, p.insurerName.trim().toLowerCase(), number]) : p.id
        const prior = current.get(key)
        if (!prior || p.coverageEndDate > prior.coverageEndDate! ||
            (+p.coverageEndDate === +prior.coverageEndDate! && openDays(p, now) === null)) current.set(key, p)
    }
    const totals = new Map<string, { currency: string; premium: number; commission: number; count: number; urgent: number; top: { id: string; commission: number }[] }>()
    for (const p of current.values()) {
        const days = openDays(p, now)
        if (days === null) continue
        const currency = p.premiumCurrency?.trim().toUpperCase() ?? ""
        const premium = Number(p.premiumAmount)
        const commission = commissionOn(rates, p.lineOfBusiness, premium)
        if (!currencies.has(currency) || !(premium > 0 && premium <= MAX_PLAUSIBLE_ANNUAL_PREMIUM) ||
            !Number.isFinite(commission) || commission < 0 || commission > premium) {
            excluded++
            continue
        }
        const total = totals.get(currency) ?? { currency, premium: 0, commission: 0, count: 0, urgent: 0, top: [] }
        total.premium += premium
        total.commission += commission
        total.count++
        if (days <= 7) total.urgent += commission
        total.top.push({ id: p.id, commission })
        totals.set(currency, total)
    }
    for (const t of totals.values()) t.top = t.top.sort((a,b) => b.commission - a.commission).slice(0, 3)
    return { totals: [...totals.values()], excluded, renewed, lost, retention: renewed + lost ? renewalRate(renewed, lost) : null }
}
