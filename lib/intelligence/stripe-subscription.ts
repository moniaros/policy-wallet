import type Stripe from "stripe-intelligence"

import { MONTHLY_EUR_CENTS, SERVICE } from "./plan"
export { SERVICE } from "./plan"

export type Binding = { customer: string; account: string; authId: string; live: boolean }
export type PaidPeriod = { subscription: string; invoice: string; start: number; end: number }
export type SubscriptionState = {
    subscribed: boolean
    paid?: PaidPeriod
    renewing?: boolean
    ending?: boolean
    pending?: boolean
}

export function objectId(value: string | { id: string } | null | undefined) {
    return typeof value === "string" ? value : value?.id
}

function currentInvoice(
    sub: Stripe.Subscription,
    binding: Binding,
    priceId: string,
    now = Math.floor(Date.now() / 1000),
) {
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
        bill.livemode !== binding.live ||
        bill.currency !== "eur" ||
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
    return { item, bill, end }
}

export function subscriptionPeriod(
    sub: Stripe.Subscription,
    binding: Binding,
    priceId: string,
    now = Math.floor(Date.now() / 1000),
): PaidPeriod | undefined {
    const current = currentInvoice(sub, binding, priceId, now)
    if (!current) return
    const { item, bill, end } = current
    if (bill.status !== "paid" || bill.amount_paid !== MONTHLY_EUR_CENTS || bill.amount_remaining !== 0) return
    return { subscription: sub.id, invoice: bill.id, start: item.current_period_start, end }
}

// Stripe can roll the period forward before collecting its automatic invoice.
// This ceiling starts at the fixed period boundary. Reads and webhook retries
// cannot extend it, and an attempted charge ends the waiting state immediately.
const RENEWAL_LIMIT = 24 * 60 * 60

async function awaitingFirstAttempt(
    stripe: Stripe,
    sub: Stripe.Subscription,
    binding: Binding,
    priceId: string,
    previous: PaidPeriod,
    now: number,
): Promise<boolean> {
    const current = currentInvoice(sub, binding, priceId, now)
    if (!current) return false
    const { item, bill } = current
    if (
        previous.subscription !== sub.id ||
        previous.invoice === bill.id ||
        previous.start >= previous.end ||
        previous.end !== item.current_period_start ||
        now >= previous.end + RENEWAL_LIMIT ||
        sub.collection_method !== "charge_automatically" ||
        sub.cancel_at_period_end ||
        sub.cancel_at ||
        bill.billing_reason !== "subscription_cycle" ||
        bill.collection_method !== "charge_automatically" ||
        (bill.status !== "draft" && bill.status !== "open") ||
        !bill.auto_advance ||
        bill.attempted !== false ||
        bill.attempt_count !== 0 ||
        bill.last_finalization_error ||
        bill.amount_paid !== 0 ||
        bill.amount_due !== MONTHLY_EUR_CENTS ||
        bill.amount_remaining !== MONTHLY_EUR_CENTS ||
        !bill.lines.data.some((line) =>
            objectId(line.pricing?.price_details?.price) === priceId &&
            line.period.start === previous.end &&
            line.period.end === item.current_period_end &&
            line.amount === MONTHLY_EUR_CENTS
        )
    ) return false

    // The saved receipt is a lookup hint only. Check both the previous invoice
    // and its charge again to exclude a refund, dispute or mismatched account.
    const prior = await stripe.invoices.retrieve(previous.invoice)
    return (
        prior.id === previous.invoice &&
        prior.livemode === binding.live &&
        objectId(prior.customer) === binding.customer &&
        objectId(prior.parent?.subscription_details?.subscription) === sub.id &&
        prior.status === "paid" &&
        prior.currency === "eur" &&
        prior.amount_paid === MONTHLY_EUR_CENTS &&
        prior.amount_remaining === 0 &&
        prior.lines.data.some((line) =>
            objectId(line.pricing?.price_details?.price) === priceId &&
            line.period.start === previous.start &&
            line.period.end === previous.end &&
            line.amount === MONTHLY_EUR_CENTS
        ) &&
        await confirmedPayment(stripe, binding, previous)
    )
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

export async function inspectSubscription(
    stripe: Stripe,
    binding: Binding,
    price: string,
    previous?: PaidPeriod,
): Promise<SubscriptionState> {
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
    // A Stripe simulation can be months ahead of the server. Only a test
    // subscription can use Stripe's clock. Live access always uses wall time.
    const clockId = !binding.live && !sub.livemode && objectId(sub.test_clock)
    const clock = clockId ? await stripe.testHelpers.testClocks.retrieve(clockId) : undefined
    if (clockId && (clock?.id !== clockId || clock.livemode || !Number.isSafeInteger(clock.frozen_time)))
        throw new Error("Invalid Stripe test clock")
    const now = clock?.frozen_time ?? Math.floor(Date.now() / 1000)
    const period = subscriptionPeriod(sub, binding, price, now)
    if (!period && previous && (await awaitingFirstAttempt(stripe, sub, binding, price, previous, now))) {
        return { subscribed: true, renewing: true }
    }
    if (!period || !(await confirmedPayment(stripe, binding, period))) {
        return { subscribed: true, pending: sub.status === "incomplete" }
    }
    return { subscribed: true, paid: period, ending: sub.cancel_at_period_end || Boolean(sub.cancel_at) }
}
