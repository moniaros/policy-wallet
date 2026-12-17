import { premiumCode, hasRecordedPremium, premiumCurrencyOf, type PremiumPolicyLike } from "./premium-footprint"
import { formatCurrency } from "../i18n/format"
import { resolvePolicyLifecycle } from "../policy-status"

// The row contains the latest saved facts. The AI envelope is evidence from
// the document and can predate a correction or even a change of currency.
export function termPremium(policy: PremiumPolicyLike) {
    return hasRecordedPremium(policy) && premiumCode(premiumCurrencyOf(policy)) ? Number(policy.premiumAmount) : null
}

export function termPremiumDisplay(policy: PremiumPolicyLike, language: "el" | "en") {
    const amount = termPremium(policy)
    return amount === null ? null : formatCurrency(amount, language, { currency: premiumCurrencyOf(policy), decimals: 2 })
}

export function premiumComparison(policies: PremiumPolicyLike[]) {
    const currencies = new Set(policies.map(premiumCurrencyOf))
    const sameCurrency = currencies.size === 1
    const complete = policies.length > 0 && policies.every(p => termPremium(p) !== null)
    const amounts = policies.map(termPremium)
    return {
        currency: sameCurrency ? premiumCurrencyOf(policies[0]) : null,
        complete,
        total: sameCurrency && complete ? amounts.reduce<number>((sum, value) => sum + value!, 0) : null,
    }
}

export function policyOrigin(policy: { acordData?: unknown; reviewState?: string | null }) {
    const data = policy.acordData as { entryMethod?: string; editedBy?: string; extraction?: unknown } | null
    if (policy.reviewState === "confirmed") return "confirmed"
    if (data?.editedBy === "owner") return data.entryMethod === "manual" && !data.extraction ? "manual" : "edited"
    if (data?.editedBy === "advisor") return "advisor"
    if (data?.extraction) return "extracted"
    if (data?.entryMethod === "manual") return "manual"
    return "unknown"
}

export function policyFormDate(value: Date | string | null | undefined) {
    if (!value) return ""
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : ""
}

export function effectiveEndInput(policy: PremiumPolicyLike) {
    return policyFormDate(resolvePolicyLifecycle(policy).endDate)
}

export function premiumForPrompt(policy: PremiumPolicyLike) {
    const amount = termPremium(policy)
    if (amount === null) return "unknown"
    return `${amount} ${premiumCode(policy.premiumCurrency) ?? "(currency unknown)"}`
}

/** The dashboard looks ahead from today in Athens, including the entire last
 * day of cover. Pass the current terms from selectPremiumBearingPolicies. */
export function upcomingTermEnds<T extends PremiumPolicyLike>(current: T[], now: Date) {
    return current.flatMap(policy => {
        const { endDate, daysUntilExpiry: days } = resolvePolicyLifecycle(policy, now)
        return endDate && days !== null && days >= 0 && days <= 180
            ? [{ policy, endDate, days }] : []
    }).sort((a, b) => a.endDate.getTime() - b.endDate.getTime())
}
