import {
    selectPremiumBearingPolicies,
    premiumCode,
    hasRecordedPremium,
    type PremiumPolicyLike,
} from "@/lib/wallet/premium-footprint"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { resolvePolicyLifecycle } from "@/lib/policy-status"

type RecordRow = PremiumPolicyLike & { ownerUserId: string }
export type Portfolio = {
    policyCount: number
    measured: number
    premiums: number
    top: string | null
    concentration: number | null
    expiring: number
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
        expiring = 0,
        unknownDuration = 0
    const limit = now.getTime() + 30 * 86400000
    for (const rows of owners.values()) {
        const result = selectPremiumBearingPolicies(rows, now)
        unknownDuration += result.unknownDurationCount
        for (const row of result.policies) {
            policyCount++
            const end = resolvePolicyLifecycle(row, now).endDate?.getTime()
            if (end !== undefined && end >= now.getTime() && end <= limit) expiring++
            if (!hasRecordedPremium(row) || premiumCode(row.premiumCurrency) !== "EUR") continue
            const insurer = resolveInsurerDisplay(row.insurerName).displayName
            if (!insurer) continue
            const amount = Number(row.premiumAmount)
            measured++
            premiums += amount
            insurers.set(insurer, (insurers.get(insurer) ?? 0) + amount)
        }
    }
    const first = Array.from(insurers).sort((a, b) => b[1] - a[1])[0]
    return {
        policyCount,
        measured,
        premiums,
        top: first?.[0] ?? null,
        concentration: first && premiums > 0 ? (100 * first[1]) / premiums : null,
        expiring,
        unknownDuration,
    }
}
