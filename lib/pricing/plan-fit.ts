import { planClaim } from "@/lib/marketing/plan-claims"
import { defaultEntitlementsForTier, type TierKey } from "./plan-defaults"
import type { BillingPeriod, PublicPricingPlan } from "./public-pricing-content"

export type PlanFit =
    | { audience: "policyholder"; capacity: number | null; reminders: boolean; analysis: boolean; household: boolean }
    | { audience: "agent"; capacity: number | null; seats: number | null; automation: boolean; commissions: boolean }

export function planFit(tier: TierKey, limits = defaultEntitlementsForTier(tier)): PlanFit {
    if ("policies" in limits) return {
        audience: "policyholder",
        capacity: limits.policies,
        reminders: planClaim("renewalLadder", tier, limits) === true,
        analysis: planClaim("deepAnalysis", tier, limits) === true,
        household: planClaim("householdReview", tier, limits) === true,
    }
    return {
        audience: "agent",
        capacity: limits.maxCustomers,
        automation: limits.renewalAutomation,
        commissions: limits.commissionTracking,
        seats: limits.teamMembers,
    }
}

export type Need =
    | { audience: "policyholder"; count: number; goal: "organize" | "reminders" | "analysis" | "household" }
    | { audience: "agent"; count: number; goal: "organize" | "automation" | "commissions"; seats: number }

function fits(n: number, limit: number | null) {
    return Number.isSafeInteger(n) && n > 0 && (limit === null || (Number.isSafeInteger(limit) && limit >= n))
}

function supports(fit: PlanFit | undefined, need: Need) {
    if (!fit || !fits(need.count, fit.capacity)) return false
    if (need.audience === "agent" && fit.audience === "agent")
        return fits(need.seats, fit.seats) && (need.goal === "organize" || fit[need.goal] === true)
    return need.audience === "policyholder" && fit.audience === "policyholder" &&
        (need.goal === "organize" || fit[need.goal] === true)
}

export function yearDifference(plan: PublicPricingPlan) {
    if (!plan.pricing.annual) return null
    // Compare the two real billing periods in integer cents, before promotions.
    return (12 * Math.round(plan.pricing.monthly.value * 100) - Math.round(plan.pricing.annual.value * 100)) / 100
}

export function findPlan(plans: PublicPricingPlan[], need: Need, period: BillingPeriod) {
    const choices = plans.flatMap(plan => {
        if (plan.isContactPlan || !supports(plan.fit, need)) return []
        const monthly = plan.pricing.monthly.value
        const rate = period === "monthly" ? monthly : plan.pricing.annual?.value ?? (monthly === 0 ? 0 : undefined)
        if (rate === undefined || !Number.isFinite(rate) || rate < 0 || !Number.isFinite(monthly) || monthly < 0 ||
            (rate > 0 && !plan.checkoutPlanId) || (rate === 0 && monthly > 0)) return []
        return [{ plan, rate }]
    })
    return choices.sort((a, b) => a.rate - b.rate)[0] ?? null
}
