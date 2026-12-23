/**
 * What the LIVE Stripe account itself says about being ready to sell. Read from
 * Stripe, never assumed from the presence of a key. Shown to admins on
 * /admin/launch-readiness. The one thing no check can do is a real purchase and
 * a real cancellation: docs/planning/CHECKOUT_OPENING.md has the steps.
 */
import { env } from "@/lib/env"
import { stripe } from "@/lib/stripe"
import { getSiteOrigin } from "@/lib/seo/site"

/** The events app/api/v1/billing/webhook needs to grant, renew and end a plan. */
export const REQUIRED_WEBHOOK_EVENTS = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.expired",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
] as const

export type OpeningCheck = { id: string; status: "pass" | "warn"; message: string }

async function check(id: string, passes: string, run: () => Promise<string | null>): Promise<OpeningCheck> {
    try {
        const problem = await run()
        return { id, status: problem ? "warn" : "pass", message: problem ?? passes }
    } catch (error) {
        // A restricted key may not read this. Unknown is never reported as ready.
        const reason = error instanceof Error ? error.name : "unknown error"
        return { id, status: "warn", message: `Could not be read from Stripe (${reason}). Check it in the Stripe dashboard.` }
    }
}

export function runStripeOpeningChecks(): Promise<OpeningCheck[]> {
    return Promise.all([
        check("stripe_account", "Stripe can take payments and pay out.", async () => {
            const account = await stripe.accounts.retrieveCurrent()
            if (!account.charges_enabled) return "Stripe is not accepting charges on this account."
            if (!account.payouts_enabled) return "Stripe is not paying out from this account."
            return null
        }),
        check("stripe_statement_name", "The name on card statements is PolicyWallet's.", async () => {
            const account = await stripe.accounts.retrieveCurrent()
            const name = account.settings?.payments?.statement_descriptor ?? ""
            return /policy\s?wallet/i.test(name)
                ? null
                : `Card statements will read "${name || "nothing"}". Customers dispute names they do not recognise.`
        }),
        check("stripe_webhook", "Payment notices reach the billing address with every event it needs.", async () => {
            const url = `${getSiteOrigin()}/api/v1/billing/webhook`
            const endpoints = await stripe.webhookEndpoints.list({ limit: 100 })
            const endpoint = endpoints.data.find((e) => e.url === url && e.status === "enabled")
            if (!endpoint) return `No enabled payment notice is sent to ${url}.`
            const sent = endpoint.enabled_events as string[]
            const missing = sent.includes("*") ? [] : REQUIRED_WEBHOOK_EVENTS.filter((event) => !sent.includes(event))
            return missing.length ? `Payment notices leave out: ${missing.join(", ")}.` : null
        }),
        check("stripe_cancellation", "Customers can cancel by themselves, at the end of the paid period.", async () => {
            const id = env.STRIPE_PORTAL_CONFIGURATION_ID?.trim()
            const portal = id
                ? await stripe.billingPortal.configurations.retrieve(id)
                : (await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 })).data[0]
            if (!portal?.active) return "There is no active billing portal."
            const cancel = portal.features.subscription_cancel
            return cancel.enabled && cancel.mode === "at_period_end"
                ? null
                : "The billing portal does not cancel at the end of the paid period."
        }),
        check("stripe_consumer_vat", "Consumer VAT is worked out by Stripe.", async () => {
            if (!env.STRIPE_POLICYHOLDER_TAX_CODE?.trim()) {
                return "STRIPE_POLICYHOLDER_TAX_CODE is not set, so invoices will not show VAT."
            }
            const settings = await stripe.tax.settings.retrieve()
            return settings.status === "active" ? null : "Stripe Tax is not active."
        }),
    ])
}
