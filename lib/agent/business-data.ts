import { commissionRate, type CommissionRates } from "@/lib/agent/commission"
import { currencyOf } from "@/lib/agent/premium-totals"
import { MAX_PLAUSIBLE_ANNUAL_PREMIUM } from "@/lib/agent/revenue"
import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { calendarDaysUntil, resolvePolicyLifecycle } from "@/lib/policy-status"
import { canAgentUseFeature } from "@/lib/subscription-entitlements"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { displayInsurerName } from "@/lib/wallet/policy-identity"
import { selectPremiumBearingPolicies } from "@/lib/wallet/premium-footprint"
import { BUSINESS_KIND, businessPlanSchema, type BookLine, type BusinessPlan } from "./business-test"

export interface SavedPlan extends Omit<BusinessPlan, "kind"> { id: string }

/** The advisor's book as the business test counts it: in force, one row per policy number, priced in euros. */
export async function loadBusiness(agentUserId: string, now = new Date()) {
    const [visibility, showsCommission] = await Promise.all([
        getAgentPolicyVisibilityWhere(agentUserId),
        // Commission figures are part of a paid plan, as on /commissions. Premiums are not.
        canAgentUseFeature(agentUserId, "commissionTracking"),
    ])
    const [policies, profile, entries] = await Promise.all([
        db.policy.findMany({
            where: { ...visibility, status: { not: "deleted" } },
            select: {
                id: true, ownerUserId: true, insurerName: true, policyNumber: true, lineOfBusiness: true, status: true,
                startDate: true, endDate: true, premiumAmount: true, premiumCurrency: true, acordData: true,
            },
        }),
        showsCommission ? db.agentProfile.findUnique({ where: { userId: agentUserId }, select: { commissionRates: true } }) : null,
        db.reviewEntry.findMany({ where: { userId: agentUserId, kind: BUSINESS_KIND }, select: { id: true, details: true }, orderBy: { updatedAt: "desc" } }),
    ])
    const relationships = await db.customerRelationship.findMany({
        where: { ...liveAgentRelationshipsWhere(agentUserId), policyholderUserId: { in: [...new Set(policies.map((p) => p.ownerUserId))] } },
        select: { policyholderUserId: true, agentUserId: true, activationStatus: true, customer: { select: { name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } } },
    })
    const names = new Map(relationships.map((r) => [r.policyholderUserId, presentCustomerIdentity(r, r.customer, 1).name]))
    const inForce = selectPremiumBearingPolicies(policies.filter((p) => names.has(p.ownerUserId)), now).policies
    const book = inForce.flatMap((policy): BookLine[] => {
        const premium = Number(policy.premiumAmount ?? 0)
        if (currencyOf(policy) !== "EUR" || !(premium > 0 && premium <= MAX_PLAUSIBLE_ANNUAL_PREMIUM)) return []
        const { endDate } = resolvePolicyLifecycle(policy, now)
        return [{
            policyId: policy.id,
            clientId: policy.ownerUserId,
            client: names.get(policy.ownerUserId) ?? "",
            insurer: displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName) ?? "—",
            line: normalizeBranch(policy.lineOfBusiness).id,
            premium,
            rate: showsCommission ? commissionRate(profile?.commissionRates as CommissionRates, policy.lineOfBusiness) : null,
            daysLeft: endDate ? calendarDaysUntil(endDate, now) : null,
        }]
    })
    const plans = entries.flatMap(({ id, details }): SavedPlan[] => {
        const parsed = businessPlanSchema.safeParse(details)
        if (!parsed.success) return []
        const { kind: _kind, ...plan } = parsed.data
        return [{ id, ...plan }]
    })
    return { book, excluded: inForce.length - book.length, showsCommission, plans }
}
