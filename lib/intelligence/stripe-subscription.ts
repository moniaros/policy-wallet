import type Stripe from "stripe-intelligence"

import { MONTHLY_EUR_CENTS, SERVICE } from "./plan"
export { SERVICE } from "./plan"

export type Binding = { customer: string; account: string; authId: string; live: boolean }
export type PaidPeriod = { subscription: string; invoice: string; start: number; end: number }
export type SubscriptionState = {
    subscribed: boolean
    paid?: PaidPeriod
    ending?: boolean
    pending?: boolean
}

export function objectId(value: string | { id: string } | null | undefined) {
    return typeof value === "string" ? value : value?.id
}

export function subscriptionPeriod(
    sub: Stripe.Subscription,
    binding: Binding,
    priceId: string,
    now = Math.floor(Date.now() / 1000),
): PaidPeriod | undefined {
    const item = sub.items.data[0]
    const bill = sub.latest_invoice
    if (
        sub.livemode !== binding.live ||
        objectId(sub.customer) !== binding.customer ||
        sub.status !== "active" ||
        sub.pause_collection ||
        sub.ended_at ||
        sub.metadata.service !== SERVICE ||
        sub.metadata.account !== binding.account ||
        sub.items.has_more ||
        sub.items.data.length !== 1 ||
        !item ||
        item.quantity !== 1 ||
        item.price.id !== priceId ||
        item.price.currency !== "eur" ||
        item.price.unit_amount !== MONTHLY_EUR_CENTS ||
        item.price.tax_behavior !== "inclusive" ||
        item.price.recurring?.interval !== "month" ||
        item.price.recurring.interval_count !== 1 ||
        !bill ||
        typeof bill === "string" ||
        bill.status !== "paid" ||
        bill.livemode !== binding.live ||
        bill.currency !== "eur" ||
        bill.amount_paid !== MONTHLY_EUR_CENTS ||
        bill.amount_remaining !== 0 ||
        objectId(bill.customer) !== binding.customer ||
        objectId(bill.parent?.subscription_details?.subscription) !== sub.id ||
        !bill.lines.data.some(
            (line) =>
                objectId(line.pricing?.price_details?.price) === priceId &&
                line.period.start <= now &&
                line.period.end > now &&
                line.amount > 0,
        )
    )
        return
    const end = Math.min(item.current_period_end, sub.cancel_at ?? item.current_period_end)
    if (!(item.current_period_start <= now && now < end)) return
    return { subscription: sub.id, invoice: bill.id, start: item.current_period_start, end }
}

// A Stripe invoice can stay "paid" after a refund. Require a captured, undisputed
// payment on the current invoice. Do not treat free trials or credits as a sale.
export async function confirmedPayment(stripe: Stripe, binding: Binding, period: PaidPeriod) {
    const payments = await stripe.invoicePayments.list({
        invoice: period.invoice,
        status: "paid",
        limit: 10,
        expand: ["data.payment.payment_intent.latest_charge", "data.payment.charge"],
    })
    return payments.data.some((entry) => {
        if (
            entry.livemode !== binding.live ||
            entry.status !== "paid" ||
            !entry.amount_paid ||
            objectId(entry.invoice) !== period.invoice
        )
            return false
        const intent = entry.payment.payment_intent
        const charge =
            entry.payment.type === "charge"
                ? entry.payment.charge
                : intent && typeof intent !== "string" && intent.status === "succeeded"
                  ? intent.latest_charge
                  : null
        return (
            charge &&
            typeof charge !== "string" &&
            charge.paid &&
            charge.captured &&
            charge.livemode === binding.live &&
            charge.currency === "eur" &&
            charge.amount_captured === MONTHLY_EUR_CENTS &&
            !charge.disputed &&
            !charge.refunded &&
            charge.amount_refunded < charge.amount_captured &&
            objectId(charge.customer) === binding.customer
        )
    })
}

export async function inspectSubscription(stripe: Stripe, binding: Binding, price: string): Promise<SubscriptionState> {
    const subscriptions = await stripe.subscriptions.list({
        customer: binding.customer,
        limit: 100,
        expand: ["data.latest_invoice"],
    })
    // This customer is exclusive to this service. A failing renewal should
    // lead to recovery in the portal, never a second recurring charge.
    const current = subscriptions.data.filter((s) => !["canceled", "incomplete_expired"].includes(s.status))
    if (subscriptions.has_more || current.length > 1) return { subscribed: true }
    const sub = current[0]
    if (!sub) return { subscribed: false }
    const period = subscriptionPeriod(sub, binding, price)
    if (!period || !(await confirmedPayment(stripe, binding, period))) {
        return { subscribed: true, pending: sub.status === "incomplete" }
    }
    return { subscribed: true, paid: period, ending: sub.cancel_at_period_end || Boolean(sub.cancel_at) }
}
