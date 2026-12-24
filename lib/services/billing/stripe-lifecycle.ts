import type Stripe from "stripe"
import { db } from "@/lib/db"
import { stripe } from "@/lib/stripe"
import { extractSubscriptionPeriod } from "@/lib/billing/subscription-period"
import { extractStripeCustomerId, persistStripeCustomerId } from "@/lib/billing"

/**
 * Sync Stripe-side subscription lifecycle into the local DB. Before this
 * existed, the v1 webhook only handled checkout.session.completed: failed
 * payments were never marked past_due (no dunning) and cancellations made
 * inside Stripe (incl. the billing portal) never reached the app — the
 * legacy /api/stripe/webhook was the only place with this logic.
 *
 * Status mapping is deliberately coarse because entitlements gate on
 * status === "active" (lib/subscription-entitlements.ts): `past_due` pauses
 * access during dunning and `invoice.paid` restores it.
 */

const HANDLED_EVENTS = new Set([
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
])

export function isStripeLifecycleEvent(eventType: string): boolean {
    return HANDLED_EVENTS.has(eventType)
}

function mapStripeStatus(stripeStatus: string): "active" | "past_due" | "expired" {
    if (stripeStatus === "active" || stripeStatus === "trialing") return "active"
    if (stripeStatus === "past_due") return "past_due"
    // canceled, unpaid, incomplete, incomplete_expired, paused
    return "expired"
}

// Stripe moved the reference to parent.subscription_details in Basil.
// Older webhook endpoints can still send an expanded object or an ID at the root.
function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
    type Reference = string | { id?: string } | null
    const { parent, subscription } = invoice as {
        parent?: { type?: string; subscription_details?: { subscription?: Reference } | null } | null
        subscription?: Reference
    }
    const sub = parent
        ? parent.type === "subscription_details" ? parent.subscription_details?.subscription : null
        : subscription
    const id = typeof sub === "string" ? sub : sub?.id
    return typeof id === "string" && id ? id : null
}

/**
 * The Stripe account can also deliver events for other products. Check
 * ownership locally before requesting a subscription or touching a profile.
 * Delivery order is not guaranteed. Read the current subscription for mutable
 * events so a late failed invoice cannot suspend someone who already paid.
 */
export async function handleStripeLifecycleEvent(event: Stripe.Event): Promise<boolean> {
    if (!isStripeLifecycleEvent(event.type)) return false
    const stripeSubscriptionId = event.type === "invoice.paid" || event.type === "invoice.payment_failed"
        ? invoiceSubscriptionId(event.data.object as Stripe.Invoice)
        : (event.data.object as Stripe.Subscription).id
    if (!stripeSubscriptionId) return false

    const local = await db.subscription.findUnique({
        where: { stripeSubscriptionId },
        select: { id: true, userId: true, status: true, autoRenew: true, stripePriceId: true, stripeStatus: true, updatedAt: true, plan: { select: { displayName: true } } },
    })
    if (!local) return false

    if (event.type === "customer.subscription.deleted") {
        const updated = await db.subscription.updateMany({
            where: { stripeSubscriptionId },
            data: { status: "expired", autoRenew: false, stripeStatus: "canceled" },
        })
        if (updated.count && local.status !== "expired") {
            await notifySubscriptionExpired(local.userId, local.id, event.id)
        }
        return updated.count > 0
    }

    // A deletion is terminal. Do not fetch it again for delayed invoices.
    if (local.stripeStatus === "canceled") return false

    // Let Stripe retry on a transient failure. Guessing "active" here used to
    // grant access even when the subscription had already been cancelled.
    const stripeSub = await stripe.subscriptions.retrieve(stripeSubscriptionId)
    const nextStatus = mapStripeStatus(stripeSub.status)
    const period = extractSubscriptionPeriod(stripeSub)
    const nextPriceId = stripeSub.items?.data?.[0]?.price?.id ?? null
    const updated = await db.subscription.updateMany({
        where: { id: local.id, updatedAt: local.updatedAt },
        data: {
            status: nextStatus,
            stripeStatus: stripeSub.status,
            autoRenew: nextStatus !== "expired" && period.renews,
            ...(nextPriceId ? { stripePriceId: nextPriceId } : {}),
            ...(period.start ? { currentPeriodStart: period.start } : {}),
            ...(period.end ? { currentPeriodEnd: period.end } : {}),
        },
    })
    // A concurrent cancellation or renewal won the race. Retry against fresh
    // state, without sending a notification based on the stale read.
    if (!updated.count) throw new Error("Subscription changed during billing sync")

    if (nextStatus !== "expired") {
        await persistStripeCustomerId(local.userId, extractStripeCustomerId(stripeSub.customer))
    }
    // Stopped in the Stripe portal. A stop made in the app has already switched
    // autoRenew off by now and sent its own message.
    if (nextStatus === "active" && local.autoRenew && !period.renews && period.end) {
        const { notifyRenewalStopped } = await import("@/lib/billing/subscription-notices")
        await notifyRenewalStopped(local.userId, stripeSubscriptionId, local.plan.displayName, period.end, new Date(event.created * 1000))
    }
    if (nextStatus === "expired" && local.status !== "expired") {
        await notifySubscriptionExpired(local.userId, local.id, event.id)
    } else if (event.type === "invoice.payment_failed" && nextStatus === "past_due") {
        await notifyPaymentFailed(local.userId, local.id, event.id)
    } else if (nextPriceId && local.stripePriceId && nextPriceId !== local.stripePriceId) {
        await notifyPlanChanged(local.userId, local.id, event.id)
    }
    return true
}

// ── Notifications ────────────────────────────────────────────────────────────
//
// A persisted event already owns delivery (including retries and duplicate
// receipts). Send directly only if the event could not be recorded.
async function notifyPaymentFailed(userId: string, subscriptionId: string, eventId: string): Promise<void> {
    const { publishPaymentFailed } = await import("@/lib/events/publishers")
    const published = await publishPaymentFailed({ userId, subscriptionId, stripeEventId: eventId })
    if (published?.eventId) return

    const { emit } = await import("@/lib/notifications/dispatch")
    await emit({
        event: "payment_failed",
        userId,
        title: {
            el: "Η πληρωμή σας απέτυχε",
            en: "Your payment failed",
        },
        message: {
            el: "Δεν καταφέραμε να χρεώσουμε την κάρτα σας, οπότε οι επί πληρωμή λειτουργίες είναι προσωρινά σε παύση. Ενημερώστε τον τρόπο πληρωμής σας για να συνεχίσετε.",
            en: "We could not charge your card, so your paid features are paused for now. Update your payment method to restore them.",
        },
        relatedObjectType: "subscription",
        relatedObjectId: subscriptionId,
        dedupeKey: `stripe:${eventId}`,
    })
}

async function notifySubscriptionExpired(userId: string, subscriptionId: string, eventId: string): Promise<void> {
    const { publishSubscriptionExpired } = await import("@/lib/events/publishers")
    const published = await publishSubscriptionExpired({ userId, subscriptionId, stripeEventId: eventId })
    if (published?.eventId) return

    const { emit } = await import("@/lib/notifications/dispatch")
    await emit({
        event: "subscription_expired",
        userId,
        title: {
            el: "Η συνδρομή σας έληξε",
            en: "Your subscription has ended",
        },
        message: {
            el: "Ο λογαριασμός σας επέστρεψε στο δωρεάν πλάνο. Τα ασφαλιστήριά σας και τα δεδομένα σας παραμένουν στη θέση τους.",
            en: "Your account has returned to the free plan. Your policies and your data stay exactly where they are.",
        },
        relatedObjectType: "subscription",
        relatedObjectId: subscriptionId,
        dedupeKey: `stripe:${eventId}`,
    })
}

async function notifyPlanChanged(userId: string, subscriptionId: string, eventId: string): Promise<void> {
    const { publishSubscriptionChanged } = await import("@/lib/events/publishers")
    const published = await publishSubscriptionChanged({ userId, subscriptionId, stripeEventId: eventId })
    if (published?.eventId) return

    const { emit } = await import("@/lib/notifications/dispatch")
    await emit({
        event: "subscription_upgraded",
        userId,
        title: {
            el: "Το πλάνο σας άλλαξε",
            en: "Your plan changed",
        },
        message: {
            el: "Η αλλαγή του πλάνου σας ολοκληρώθηκε και ισχύει άμεσα.",
            en: "Your plan change is complete and applies from now.",
        },
        relatedObjectType: "subscription",
        relatedObjectId: subscriptionId,
        dedupeKey: `stripe:${eventId}`,
    })
}
