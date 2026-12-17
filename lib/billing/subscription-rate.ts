import type Stripe from "stripe"
import { extractSubscriptionPeriod } from "./subscription-period"
import { stripe } from "@/lib/stripe"
import { configuredStripeMode } from "@/lib/pricing/stripe-mode"

export type SubscriptionRate = { amountEur: number; period: "monthly" | "annual"; trial?: { endsAt: string; renewing: boolean } }
export type TrialRate = SubscriptionRate & { trial: NonNullable<SubscriptionRate["trial"]> }

export function verifiedSubscriptionRate(
    sub: Stripe.Subscription, subscriptionId: string, customerId: string
): SubscriptionRate | null {
    const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id
    if (customer !== customerId || sub.id !== subscriptionId || !["active", "trialing"].includes(sub.status)) return null
    // Do not turn multiple items, discounts or a non-EUR contract into a
    // misleading single price. Detailed invoices remain in the portal.
    const [item] = sub.items?.data ?? []
    if (!item?.price || sub.items.has_more || sub.items.data.length !== 1 || item.quantity !== 1 ||
        sub.discounts?.length || item.discounts?.length) return null
    const { recurring, currency, unit_amount } = item.price
    if (currency !== "eur" || unit_amount == null || recurring?.interval_count !== 1 ||
        (recurring.interval !== "month" && recurring.interval !== "year")) return null
    const rate: SubscriptionRate = { amountEur: unit_amount / 100, period: recurring.interval === "year" ? "annual" : "monthly" }
    if (sub.status === "trialing" && sub.trial_end && typeof sub.cancel_at_period_end === "boolean") {
        // A scheduled cancellation may shorten the trial. A later one still allows conversion.
        const { end, renews } = extractSubscriptionPeriod({ ...sub, current_period_end: sub.trial_end })
        if (end && end.getTime() > Date.now()) rate.trial = { endsAt: end.toISOString(), renewing: renews }
    }
    return rate
}

// A catalog row sells both periods and can change after a purchase. Neither
// its default interval nor the duration of a trial tells us what was bought.
export async function subscriptionRate(
    subscriptionId: string | null,
    customerId: string | null
): Promise<SubscriptionRate | null> {
    if (!subscriptionId || !customerId || configuredStripeMode() === "unconfigured") return null
    try {
        const sub = await stripe.subscriptions.retrieve(subscriptionId, {}, { maxNetworkRetries: 0, timeout: 2500 })
        return verifiedSubscriptionRate(sub, subscriptionId, customerId)
    } catch {
        // Keep cancellation accessible during a temporary provider outage.
        return null
    }
}
