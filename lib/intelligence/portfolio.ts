import {
    selectPremiumBearingPolicies,
    premiumCode,
    hasRecordedPremium,
    type PremiumPolicyLike,
} from "@/lib/wallet/premium-footprint"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { resolvePolicyLifecycle } from "@/lib/policy-status"

import { expiryTotals, type ExpirySummary } from "./renewal-value"

type RecordRow = PremiumPolicyLike & { ownerUserId: string }
export type Portfolio = {
    policyCount: number
    measured: number
    premiums: number
    top: string | null
    concentration: number | null
    expiring: number
    expiry: ExpirySummary[]
    unknownDuration: number
}

// Deduplicate within each owner only. Never return names of clients, policy identifiers, documents or individual premiums.
export function portfolioTotals(input: RecordRow[], now = new Date()): Portfolio {
    const owners = new Map<string, RecordRow[]>()
    for (const row of input) {
        const list = owners.get(row.ownerUserId) ?? []
        list.push(row)
        owners.set(row.ownerUserId, list)
    }
    const insurers = new Map<string, number>()
    let policyCount = 0,
        measured = 0,
        premiums = 0,
        unknownDuration = 0
    const expiries = expiryTotals()
    for (const rows of owners.values()) {
        const result = selectPremiumBearingPolicies(rows, now)
        unknownDuration += result.unknownDurationCount
        for (const row of result.policies) {
            policyCount++
            const { daysUntilExpiry } = resolvePolicyLifecycle(row, now)
            const insurer = resolveInsurerDisplay(row.insurerName).displayName
            const known = hasRecordedPremium(row) && premiumCode(row.premiumCurrency) === "EUR"
            const amount = known ? Number(row.premiumAmount) : 0
            expiries.add(daysUntilExpiry, known ? Math.round(amount * 100) : null, insurer)
            if (!known || !insurer) continue
            measured++
            premiums += amount
            insurers.set(insurer, (insurers.get(insurer) ?? 0) + amount)
        }
    }
    const expiry = expiries.results()
    const first = Array.from(insurers).sort((a, b) => b[1] - a[1])[0]
    return {
        policyCount,
        measured,
        premiums,
        top: first?.[0] ?? null,
        concentration: first && premiums > 0 ? (100 * first[1]) / premiums : null,
        expiry,
        expiring: expiry.find(row => row.days === 30)!.count,
        unknownDuration,
    }
}
