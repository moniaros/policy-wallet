import { stripe } from "@/lib/stripe"
import { configuredStripeMode } from "@/lib/pricing/stripe-mode"

export type SubscriptionRate = { amountEur: number; period: "monthly" | "annual" }

// A catalog row sells both periods and can change after a purchase. Neither
// its default interval nor the duration of a trial tells us what was bought.
export async function subscriptionRate(
    subscriptionId: string | null,
    customerId: string | null
): Promise<SubscriptionRate | null> {
    if (!subscriptionId || !customerId || configuredStripeMode() === "unconfigured") return null
    try {
        const sub = await stripe.subscriptions.retrieve(subscriptionId, {}, { maxNetworkRetries: 0, timeout: 2500 })
        const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id
        if (customer !== customerId || sub.id !== subscriptionId || !["active", "trialing"].includes(sub.status)) return null
        // Do not turn multiple items, discounts or a non-EUR contract into a
        // misleading single price. Detailed invoices remain in the portal.
        const [item] = sub.items.data
        if (sub.items.has_more || sub.items.data.length !== 1 || !item || item.quantity !== 1 ||
            sub.discounts?.length || item.discounts?.length) return null
        const { recurring, currency, unit_amount } = item.price
        if (currency !== "eur" || unit_amount == null || recurring?.interval_count !== 1 ||
            (recurring.interval !== "month" && recurring.interval !== "year")) return null
        return { amountEur: unit_amount / 100, period: recurring.interval === "year" ? "annual" : "monthly" }
    } catch {
        // Keep cancellation accessible during a temporary provider outage.
        return null
    }
}
