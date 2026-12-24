import type Stripe from "stripe"
import * as Sentry from "@sentry/nextjs"
import { db } from "@/lib/db"
import { stripe } from "@/lib/stripe"
import { emit } from "@/lib/notifications/dispatch"
import { formatDate, formatDateTime } from "@/lib/i18n/format"
import { configuredStripeMode } from "@/lib/pricing/stripe-mode"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { extractSubscriptionPeriod } from "@/lib/billing/subscription-period"
import { verifiedSubscriptionRate, type SubscriptionRate } from "@/lib/billing/subscription-rate"

/**
 * What a customer is told in writing about their own contract: that it began,
 * that its renewal was stopped, and that a charge they may have forgotten is
 * near (a trial about to end, a yearly renewal).
 *
 * Amounts and dates are read from the Stripe subscription, never from the plan
 * catalogue: a plan row can change after somebody bought. Where the price is
 * not one plain figure (a promotion, for example) no figure is given.
 */
type Text = { el: string; en: string }
type Lang = keyof Text
export type Notice = { title: Text; message: Text }

const both = (build: (language: Lang) => string): Text => {
    const [el, en] = (["el", "en"] as const).map(build)
    return { el, en }
}
const day = (date: Date, language: Lang) => formatDate(date, language, { day: "numeric", month: "long", year: "numeric" })
const moment = (date: Date, language: Lang) => formatDateTime(date.toISOString(), language, { day: "numeric", month: "long" })

function price(rate: SubscriptionRate, language: Lang) {
    const amount = formatPlanPrice(rate.amountEur, language)
    if (language === "el") return `${amount} ${rate.period === "annual" ? "τον χρόνο" : "τον μήνα"}, με ΦΠΑ`
    return `${amount} a ${rate.period === "annual" ? "year" : "month"}, VAT included`
}

export function startedNotice({ plan, consumer, rate, end, renews }: {
    plan: string; consumer: boolean; rate: SubscriptionRate | null; end: Date; renews: boolean
}): Notice {
    const trial = rate?.trial
    return {
        title: { el: `Το πλάνο ${plan} είναι ενεργό`, en: `Your ${plan} plan is active` },
        message: both((language) => {
            const el = language === "el"
            const lines: string[] = []
            if (trial && rate) {
                const until = moment(new Date(trial.endsAt), language)
                lines.push(el ? `Η δωρεάν δοκιμή λήγει στις ${until}.` : `Your free trial ends on ${until}.`)
                if (trial.renewing) lines.push(el
                    ? `Μετά η τιμή είναι ${price(rate, language)}. Για να μη χρεωθείτε, διακόψτε την ανανέωση πριν λήξει η δοκιμή.`
                    : `After that the price is ${price(rate, language)}. To avoid the charge, stop renewal before the trial ends.`)
            } else {
                if (rate) lines.push(el ? `Τιμή: ${price(rate, language)}.` : `Price: ${price(rate, language)}.`)
                if (renews) lines.push(el
                    ? `Η συνδρομή ανανεώνεται αυτόματα στις ${day(end, language)}, εκτός αν διακόψετε την ανανέωση πριν.`
                    : `The subscription renews automatically on ${day(end, language)}, unless you stop renewal before then.`)
            }
            lines.push(el
                ? "Η διακοπή ανανέωσης και τα τιμολόγια βρίσκονται στη σελίδα της συνδρομής σας."
                : "You can stop renewal and find your invoices on your subscription page.")
            if (consumer) lines.push(el
                ? "Από την ίδια σελίδα μπορείτε να υπαναχωρήσετε μέσα σε 14 ημέρες από την αγορά."
                : "You can also withdraw from the contract there within 14 days of the purchase.")
            return lines.join(" ")
        }),
    }
}

export function renewalStoppedNotice({ plan, end }: { plan: string; end: Date }): Notice {
    return {
        title: { el: "Η ανανέωση διακόπηκε", en: "Renewal is off" },
        message: {
            el: `Το πλάνο ${plan} μένει ενεργό έως τις ${day(end, "el")}. Μετά ο λογαριασμός σας επιστρέφει στο δωρεάν πλάνο, χωρίς νέα χρέωση συνδρομής. Τα δεδομένα σας παραμένουν. Έως τότε μπορείτε να ενεργοποιήσετε ξανά την ανανέωση.`,
            en: `Your ${plan} plan stays active until ${day(end, "en")}. After that your account returns to the free plan, with no new subscription charge. Your data stays. Until then you can turn renewal back on.`,
        },
    }
}

export function upcomingChargeNotice({ plan, rate, end }: { plan: string; rate: SubscriptionRate | null; end: Date }): Notice {
    const trial = Boolean(rate?.trial)
    return {
        title: trial
            ? { el: `Η δωρεάν δοκιμή λήγει στις ${day(end, "el")}`, en: `Your free trial ends on ${day(end, "en")}` }
            : { el: `Η ετήσια συνδρομή σας ανανεώνεται στις ${day(end, "el")}`, en: `Your yearly subscription renews on ${day(end, "en")}` },
        message: both((language) => {
            const until = moment(end, language)
            const cost = rate ? (language === "el" ? ` Η τιμή είναι ${price(rate, language)}.` : ` The price is ${price(rate, language)}.`) : ""
            return language === "el"
                ? `Το πλάνο ${plan} θα χρεωθεί στις ${until}.${cost} Για να μη χρεωθείτε, διακόψτε την ανανέωση πριν από τότε. Αν θέλετε να συνεχίσετε, δεν χρειάζεται καμία ενέργεια.`
                : `Your ${plan} plan will be charged on ${until}.${cost} To avoid the charge, stop renewal before then. If you want to continue, there is nothing to do.`
        }),
    }
}

const customerOf = (sub: Stripe.Subscription) => (typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? "")

/** Once per Stripe subscription, whichever of the webhook and the return page arrives first. */
export async function notifySubscriptionStarted(userId: string, plan: { displayName: string; planType: string }, sub: Stripe.Subscription) {
    const period = extractSubscriptionPeriod(sub)
    if (!period.end) return
    await emit({
        event: "subscription_started",
        userId,
        ...startedNotice({
            plan: plan.displayName,
            consumer: plan.planType !== "agent",
            rate: verifiedSubscriptionRate(sub, sub.id, customerOf(sub)),
            end: period.end,
            renews: period.renews,
        }),
        relatedObjectType: "subscription",
        relatedObjectId: sub.id,
        dedupeKey: `subscription_started:${sub.id}`,
    })
}

/** Keyed on the moment of the change: stopping, resuming and stopping again is two real events. */
export async function notifyRenewalStopped(userId: string, subscriptionId: string, plan: string, end: Date, changedAt: Date) {
    await emit({
        event: "renewal_stopped",
        userId,
        ...renewalStoppedNotice({ plan, end }),
        relatedObjectType: "subscription",
        relatedObjectId: subscriptionId,
        dedupeKey: `renewal_stopped:${subscriptionId}:${changedAt.getTime()}`,
    })
}

const DAY_MS = 86_400_000
const TRIAL_NOTICE_DAYS = 3
const ANNUAL_NOTICE_DAYS = 14
const BATCH = 200

/** Daily. Monthly renewals are left out: a letter every month is noise, not notice. */
export async function announceUpcomingCharges(now = new Date()) {
    const summary = { sent: 0, failed: 0 }
    if (configuredStripeMode() === "unconfigured") return summary

    const rows = await db.subscription.findMany({
        where: {
            status: "active", provider: "stripe", autoRenew: true, stripeSubscriptionId: { not: null },
            OR: [
                { stripeStatus: "trialing", currentPeriodEnd: { gt: now, lte: new Date(now.getTime() + TRIAL_NOTICE_DAYS * DAY_MS) } },
                {
                    currentPeriodEnd: { gt: now, lte: new Date(now.getTime() + ANNUAL_NOTICE_DAYS * DAY_MS) },
                    currentPeriodStart: { lt: new Date(now.getTime() - 300 * DAY_MS) },
                },
            ],
        },
        orderBy: { currentPeriodEnd: "asc" },
        take: BATCH,
        select: { userId: true, stripeSubscriptionId: true, plan: { select: { displayName: true } } },
    })

    for (const row of rows) {
        try {
            const sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId!)
            const { end, renews } = extractSubscriptionPeriod(sub)
            // Stripe is the one that will charge. If it says otherwise, there is nothing to announce.
            if (!end || !renews || end <= now || !["active", "trialing"].includes(sub.status)) continue
            const result = await emit({
                event: "upcoming_charge",
                userId: row.userId,
                ...upcomingChargeNotice({ plan: row.plan.displayName, rate: verifiedSubscriptionRate(sub, sub.id, customerOf(sub)), end }),
                relatedObjectType: "subscription",
                relatedObjectId: sub.id,
                dedupeKey: `upcoming_charge:${sub.id}:${end.getTime()}`,
            })
            if (result.delivered.includes("email")) summary.sent++
            else if (result.failed.length) summary.failed++
        } catch {
            summary.failed++
        }
    }
    if (summary.failed > 0) {
        Sentry.captureMessage(`Upcoming charges: ${summary.failed} notices not sent`, { level: "error", tags: { context: "upcoming_charge" } })
    }
    return summary
}
