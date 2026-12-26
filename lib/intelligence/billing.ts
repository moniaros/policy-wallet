import "server-only"
import Stripe from "stripe-intelligence"
import { LAUNCH, type Channel } from "./campaign-source"
import { createHash } from "node:crypto"
import { z } from "zod"
import { createAdminClient } from "@/lib/supabase/admin"
import { CHECKOUT_UNAVAILABLE_CODE } from "@/lib/pricing/checkout-unavailable-copy"
import { configuredStripeMode, publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"
import { MONTHLY_EUR_CENTS, BUSINESS_SOFTWARE_TAX_CODE } from "./plan"
import { SERVICE, inspectSubscription, objectId, type Binding, type PaidPeriod } from "./stripe-subscription"

// CHECKOUT_OPEN opens the wallet and agent plans. This product sells through its own live
// credentials and is switched on by having them, so the pending opening never closes it.
const OWN_SWITCH = "true"

const customerKey = "insurance_intelligence_customer"
const receiptKey = "insurance_intelligence_stripe"
const receiptSchema = z.object({
    customer: z.string(),
    invoice: z.string().regex(/^in_[a-zA-Z0-9]+$/),
    subscription: z.string(),
    start: z.number().int().positive(),
    end: z.number().int().positive(),
})
const bindingSchema = z.object({
    customer: z.string().regex(/^cus_[a-zA-Z0-9]+$/),
    live: z.boolean(),
    account: z.string().min(1),
    authId: z.string().min(1),
})

type Identity = { id: string; email?: string; app_metadata: Record<string, unknown> }
type Config = { stripe: Stripe; live: boolean; price: string; portal: string; webhook: string; desk: string }
export type BillingView = {
    paid?: PaidPeriod
    renewing?: boolean
    ending?: boolean
    portal?: boolean
    pending?: boolean
    amount?: number
    unavailable?: boolean
}

export function intelligenceStripe(requestHost?: string | null): Config | null {
    const key = process.env.INTELLIGENCE_STRIPE_KEY
    const price = process.env.INTELLIGENCE_STRIPE_PRICE_ID
    const portal = process.env.INTELLIGENCE_STRIPE_PORTAL_ID
    const webhook = process.env.INTELLIGENCE_STRIPE_WEBHOOK_SECRET
    const live = process.env.VERCEL_ENV === "production"
    if (
        !key ||
        !price?.match(/^price_[a-zA-Z0-9]+$/) ||
        !portal?.match(/^bpc_[a-zA-Z0-9]+$/) ||
        !webhook?.startsWith("whsec_")
    )
        return null
    const mode = configuredStripeMode(key)
    if (!publicCheckoutAvailability(mode, process.env.VERCEL_ENV, OWN_SWITCH).available || (mode === "live") !== live) return null
    // Auth cookies are host-specific. Never copy a caller-provided origin into a Stripe redirect.
    const host = requestHost?.toLowerCase()
    const liveBase = host === "www.policywallet.gr" ? "https://www.policywallet.gr"
        : host === "policywallet.gr" ? "https://policywallet.gr" : "https://app.policywallet.gr"
    const base = live
        ? liveBase
        : process.env.VERCEL_URL
          ? "https://" + process.env.VERCEL_URL
          : "http://localhost:3000"
    return {
        stripe: new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 }),
        live,
        price,
        portal,
        webhook,
        desk: base + "/market-desk",
    }
}

// Only Supabase admin-managed metadata can link an account. Never find a
// customer by email or accept a customer, amount or return URL from the form.
function bindingOf(identity: Identity, account: string, live: boolean) {
    const raw = identity.app_metadata[customerKey]
    if (raw == null) return null
    const binding = bindingSchema.parse(raw)
    if (binding.account !== account || binding.authId !== identity.id || binding.live !== live)
        throw new Error("Binding mismatch")
    return binding
}

async function patchAuth(id: string, field: string, value: unknown) {
    const { error } = await createAdminClient().auth.admin.updateUserById(id, { app_metadata: { [field]: value } })
    if (error) throw new Error("Unable to persist subscription")
}

async function newCustomer(config: Config, identity: Identity, account: string) {
    const customer = await config.stripe.customers.create(
        {
            email: identity.email,
            metadata: { service: SERVICE, account, authId: identity.id },
        },
        { idempotencyKey: [SERVICE, "customer", account, identity.id].join(":") },
    )
    const binding = { customer: customer.id, account, authId: identity.id, live: config.live }
    await patchAuth(identity.id, customerKey, binding)
    return binding
}

function owns(customer: Stripe.Customer | Stripe.DeletedCustomer, binding: Binding) {
    return (
        !customer.deleted &&
        customer.livemode === binding.live &&
        customer.id === binding.customer &&
        customer.metadata.service === SERVICE &&
        customer.metadata.account === binding.account &&
        customer.metadata.authId === binding.authId
    )
}

async function checkPortal(config: Config) {
    const portal = await config.stripe.billingPortal.configurations.retrieve(config.portal)
    const f = portal.features
    if (
        !portal.active ||
        portal.metadata?.service !== SERVICE ||
        portal.is_default ||
        portal.login_page?.enabled ||
        portal.livemode !== config.live ||
        !f.invoice_history.enabled ||
        !f.payment_method_update.enabled ||
        !f.subscription_cancel.enabled ||
        f.subscription_cancel.mode !== "at_period_end" ||
        f.subscription_update.enabled
    ) {
        throw new Error("Invalid billing portal")
    }
}

async function salePrice(config: Config) {
    const [price, settings, registrations] = await Promise.all([
        config.stripe.prices.retrieve(config.price, { expand: ["product"] }),
        config.stripe.tax.settings.retrieve(),
        config.stripe.tax.registrations.list({ status: "active", limit: 100 }),
        checkPortal(config),
    ])
    const product = price.product
    if (
        settings.livemode !== config.live ||
        settings.status !== "active" ||
        !registrations.data.some((r) => r.country === "GR" && r.status === "active" && r.livemode === config.live) ||
        !product ||
        typeof product === "string" ||
        product.deleted ||
        !product.active ||
        product.metadata.service !== SERVICE ||
        objectId(product.tax_code) !== BUSINESS_SOFTWARE_TAX_CODE
    )
        throw new Error(CHECKOUT_UNAVAILABLE_CODE)
    if (
        price.livemode !== config.live ||
        !price.active ||
        price.currency !== "eur" ||
        price.unit_amount !== MONTHLY_EUR_CENTS ||
        price.recurring?.interval !== "month" ||
        price.recurring.interval_count !== 1 ||
        price.recurring.usage_type !== "licensed" ||
        price.billing_scheme !== "per_unit" ||
        price.transform_quantity ||
        price.tax_behavior !== "inclusive" ||
        price.metadata.service !== SERVICE
    )
        throw new Error("Invalid subscription price")
    return price.unit_amount
}

// Only this boolean reaches the public page. No session or customer data
// is read, and checkout revalidates the live configuration on every request.
export async function intelligenceSalesOpen(): Promise<boolean> {
    const config = intelligenceStripe()
    if (!config) return false
    try {
        return (await salePrice(config)) === MONTHLY_EUR_CENTS
    } catch {
        return false
    }
}

async function reconcile(config: Config, binding: Binding, identity: Identity) {
    const prior = receiptSchema.safeParse(identity.app_metadata[receiptKey])
    const previous = prior.success && prior.data.customer === binding.customer ? prior.data : undefined
    const current = await inspectSubscription(config.stripe, binding, config.price, previous)
    // Keep the original receipt unchanged. Only a paid invoice can replace it.
    if (current.renewing) return current
    const receipt = current.paid ? { ...current.paid, customer: binding.customer } : null
    const saved = identity.app_metadata[receiptKey] as Partial<typeof receipt> | undefined
    if (
        receipt
            ? !saved ||
              saved.invoice !== receipt.invoice ||
              saved.customer !== receipt.customer ||
              saved.subscription !== receipt.subscription ||
              saved.start !== receipt.start ||
              saved.end !== receipt.end
            : saved != null
    ) {
        await patchAuth(binding.authId, receiptKey, receipt)
    }
    return current
}

export async function intelligenceBilling(identity: Identity, account: string): Promise<BillingView> {
    const config = intelligenceStripe()
    if (!config) return { unavailable: true }
    let linked = false
    try {
        const binding = bindingOf(identity, account, config.live)
        if (binding) {
            linked = true
            // The read path also repairs a missed or delayed webhook. A saved
            // receipt alone can never grant access after a refund or expiry.
            const state = await reconcile(config, binding, identity)
            if (state.renewing) return { renewing: true, portal: true }
            if (state.subscribed) return { paid: state.paid, ending: state.ending, pending: state.pending, portal: true }
        }
        return { amount: await salePrice(config), portal: linked }
    } catch {
        return { unavailable: true, portal: linked }
    }
}

async function portalUrl(config: Config, binding: Binding) {
    await checkPortal(config)
    const session = await config.stripe.billingPortal.sessions.create({
        customer: binding.customer,
        configuration: config.portal,
        return_url: config.desk,
    })
    return session.url
}

export async function billingDestination(identity: Identity, account: string, intent: "checkout" | "manage", requestHost?: string | null, channel?: Channel) {
    const config = intelligenceStripe(requestHost)
    if (!config || !publicCheckoutAvailability(config.live ? "live" : "test", process.env.VERCEL_ENV, OWN_SWITCH).available) {
        throw new Error(CHECKOUT_UNAVAILABLE_CODE)
    }
    let binding = bindingOf(identity, account, config.live)
    if (binding) {
        const customer = await config.stripe.customers.retrieve(binding.customer)
        if (!owns(customer, binding)) throw new Error("Customer mismatch")
    }
    if (intent === "manage") {
        if (!binding) throw new Error("No billing account")
        return portalUrl(config, binding)
    }
    await salePrice(config)
    binding ??= await newCustomer(config, identity, account)

    // Read the latest session first, then subscriptions. Concurrent clicks
    // either encounter the same open session or use the very same operation.
    const sessions = await config.stripe.checkout.sessions.list({ customer: binding.customer, limit: 1 })
    const last = sessions.data[0]
    const state = await inspectSubscription(config.stripe, binding, config.price)
    if (state.subscribed) return portalUrl(config, binding)
    if (last?.status === "open") {
        if (
            last.metadata?.account !== account ||
            last.metadata?.service !== SERVICE ||
            last.metadata?.price !== config.price ||
            !last.automatic_tax?.enabled ||
            last.currency !== "eur" ||
            last.amount_total !== MONTHLY_EUR_CENTS ||
            !last.url
        )
            throw new Error("Unexpected open session")
        return last.url
    }
    if (last?.status === "complete" && last.created > Date.now() / 1000 - 120) throw new Error("Checkout processing")

    const key = [SERVICE, "checkout", binding.customer, config.price, last?.id || "first"].join(":")
    // Derive a stable random suffix from Stripe's random IDs so even the
    // integration tag stays identical when retrying the same operation.
    const tag = Array.from(createHash("sha256").update(key).digest().subarray(0, 8), (n) =>
        String.fromCharCode(97 + (n % 26)),
    ).join("")
    // Acquisition only. Never change identity, price, entitlements or the retry key for a campaign.
    const attribution: Record<string, string> = channel === "linkedin" || channel === "brevo" ? { pw_campaign: LAUNCH, pw_channel: channel } : {}
    const metadata = { service: SERVICE, account, price: config.price, declared_business_country: "GR", ...attribution }
    const session = await config.stripe.checkout.sessions.create(
        {
            ui_mode: "hosted_page",
            origin_context: "web",
            integration_identifier: "hosted_web_0001_" + tag,
            customer: binding.customer,
            mode: "subscription",
            line_items: [{ price: config.price, quantity: 1 }],
            adaptive_pricing: { enabled: false },
            automatic_tax: { enabled: true },
            billing_address_collection: "required",
            customer_update: { address: "auto", name: "auto" },
            tax_id_collection: { enabled: true },
            metadata,
            subscription_data: { metadata },
            success_url: config.desk + "?billing=return",
            cancel_url: config.desk + "?billing=cancel",
        },
        { idempotencyKey: key },
    )
    if (!session.url) throw new Error("Missing session")
    return session.url
}

export async function processIntelligenceEvent(config: Config, event: Stripe.Event) {
    if (event.livemode !== config.live) throw new Error("Mode mismatch")
    if (
        (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") &&
        (event.data.object.payment_status !== "paid" || event.data.object.metadata?.service !== SERVICE)
    )
        return
    const data = event.data.object as { customer?: string | { id: string }; charge?: string | { id: string } }
    let customerId = objectId(data.customer)
    if (event.type.startsWith("charge.dispute.") && data.charge) {
        customerId = objectId((await config.stripe.charges.retrieve(objectId(data.charge)!)).customer)
    }
    if (!customerId) return
    const customer = await config.stripe.customers.retrieve(customerId)
    if (customer.deleted || customer.metadata.service !== SERVICE || !customer.metadata.authId) return
    const {
        data: { user },
        error,
    } = await createAdminClient().auth.admin.getUserById(customer.metadata.authId)
    if (error || !user) throw new Error("Auth unavailable")
    const binding = bindingOf(user, customer.metadata.account, config.live)
    if (!binding || !owns(customer, binding)) throw new Error("Unbound customer")
    await reconcile(config, binding, user)
}

// Deleting the login must not strand a recurring subscription.
export async function eraseIntelligenceCustomer(identity: Identity, account: string) {
    if (!identity.app_metadata?.[customerKey]) return
    const config = intelligenceStripe()
    if (!config) throw new Error("Intelligence billing unavailable")
    const binding = bindingOf(identity, account, config.live)!
    const customer = await config.stripe.customers.retrieve(binding.customer)
    if (customer.deleted) return
    if (!owns(customer, binding)) throw new Error("Customer mismatch")
    await config.stripe.customers.del(customer.id)
}
