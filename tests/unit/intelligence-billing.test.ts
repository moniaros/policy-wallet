// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type Stripe from "stripe-intelligence"

const api = vi.hoisted(() => ({
    customers: { create: vi.fn(), retrieve: vi.fn(), del: vi.fn() },
    prices: { retrieve: vi.fn() },
    tax: { settings: { retrieve: vi.fn() }, registrations: { list: vi.fn() } },
    subscriptions: { list: vi.fn() },
    checkout: { sessions: { list: vi.fn(), create: vi.fn() } },
    billingPortal: { configurations: { retrieve: vi.fn() }, sessions: { create: vi.fn() } },
    testHelpers: { testClocks: { retrieve: vi.fn() } },
    invoices: { retrieve: vi.fn() },
    invoicePayments: { list: vi.fn() },
    charges: { retrieve: vi.fn() },
}))
const admin = vi.hoisted(() => ({ updateUserById: vi.fn(), getUserById: vi.fn() }))
vi.mock("stripe-intelligence", () => ({
    default: class {
        constructor() {
            return api
        }
    },
}))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin } }) }))

import {
    intelligenceBilling,
    intelligenceSalesOpen,
    billingDestination,
    intelligenceStripe,
    processIntelligenceEvent,
    eraseIntelligenceCustomer,
} from "@/lib/intelligence/billing"
import { SERVICE, subscriptionPeriod } from "@/lib/intelligence/stripe-subscription"

const account = "agent"
const binding = { account, customer: "cus_123", authId: "identity", live: false }
const user = {
    id: binding.authId,
    email: "agent@example.com",
    app_metadata: { insurance_intelligence_customer: binding },
}
const first = { ...user, app_metadata: {} }
const customer = { id: binding.customer, livemode: false, metadata: { service: SERVICE, account, authId: user.id } }
const price = {
    id: "price_month",
    product: { id: "prod_test", active: true, metadata: { service: SERVICE }, tax_code: "txcd_10103001" },
    livemode: false,
    active: true,
    currency: "eur",
    unit_amount: 4900,
    metadata: { service: SERVICE },
    billing_scheme: "per_unit",
    tax_behavior: "inclusive",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
}
const now = Math.floor(Date.now() / 1000)
const period = { start: now - 100, end: now + 1000 }
const sub = {
    id: "sub_1",
    livemode: false,
    customer: customer.id,
    status: "active",
    metadata: { service: SERVICE, account },
    items: { data: [{ quantity: 1, price, current_period_start: period.start, current_period_end: period.end }] },
    latest_invoice: {
        id: "in_1",
        livemode: false,
        status: "paid",
        currency: "eur",
        amount_paid: 4900,
        amount_remaining: 0,
        customer: customer.id,
        parent: { subscription_details: { subscription: "sub_1" } },
        lines: { data: [{ pricing: { price_details: { price: price.id } }, period, amount: 4900 }] },
    },
}
const receipt = { subscription: sub.id, invoice: "in_1", ...period }
const charge = {
    livemode: false,
    customer: customer.id,
    paid: true,
    captured: true,
    amount_captured: 4900,
    amount_refunded: 0,
    currency: "eur",
}
const paid = (changes = {}) => ({
    data: [
        {
            livemode: false,
            invoice: "in_1",
            status: "paid",
            amount_paid: 4900,
            payment: {
                type: "payment_intent",
                payment_intent: { status: "succeeded", latest_charge: { ...charge, ...changes } },
            },
        },
    ],
})
const portal = {
    metadata: { service: SERVICE },
    is_default: false,
    active: true,
    livemode: false,
    features: {
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        subscription_update: { enabled: false },
    },
}
const event = {
    id: "evt_1",
    livemode: false,
    type: "invoice.paid",
    data: { object: { customer: customer.id } },
} as Stripe.Event
const sessions = api.checkout.sessions

beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("INTELLIGENCE_STRIPE_KEY", "rk_" + "test_fixture")
    vi.stubEnv("INTELLIGENCE_STRIPE_WEBHOOK_SECRET", "whsec_" + "fixture")
    vi.stubEnv("INTELLIGENCE_STRIPE_PRICE_ID", price.id)
    vi.stubEnv("INTELLIGENCE_STRIPE_PORTAL_ID", "bpc_test")
    api.customers.create.mockResolvedValue(customer)
    api.customers.retrieve.mockResolvedValue(customer)
    api.tax.settings.retrieve.mockResolvedValue({ status: "active", livemode: false })
    api.tax.registrations.list.mockResolvedValue({ data: [{ country: "GR", status: "active", livemode: false }] })
    api.prices.retrieve.mockResolvedValue(price)
    api.subscriptions.list.mockResolvedValue({ data: [sub] })
    api.invoicePayments.list.mockResolvedValue(paid())
    api.billingPortal.configurations.retrieve.mockResolvedValue(portal)
    api.billingPortal.sessions.create.mockResolvedValue({ url: "https://billing.stripe.com/test" })
    sessions.list.mockResolvedValue({ data: [] })
    sessions.create.mockResolvedValue({ url: "https://checkout.stripe.com/test" })
    admin.updateUserById.mockResolvedValue({ error: null })
    admin.getUserById.mockResolvedValue({ data: { user } })
})
afterEach(() => vi.unstubAllEnvs())

describe("Insurance Intelligence subscription", () => {
    it("blocks cross-mode or partially configured checkout, independent of default billing", async () => {
        vi.stubEnv("VERCEL_ENV", "production")
        expect(intelligenceStripe()).toBeNull()
        vi.stubEnv("VERCEL_ENV", "preview")
        vi.stubEnv("INTELLIGENCE_STRIPE_KEY", "rk_" + "live_fixture")
        expect(intelligenceStripe()).toBeNull()
        vi.stubEnv("VERCEL_ENV", "production")
        expect(intelligenceStripe()?.live).toBe(true)
        vi.stubEnv("INTELLIGENCE_STRIPE_WEBHOOK_SECRET", "")
        expect(await intelligenceBilling(first, account)).toEqual({ unavailable: true })
        expect(api.prices.retrieve).not.toHaveBeenCalled()
    })
    it.each([
        ["www.policywallet.gr", "www.policywallet.gr"],
        ["policywallet.gr", "policywallet.gr"],
        ["app.policywallet.gr", "app.policywallet.gr"],
        ["www.policywallet.gr.example.org", "app.policywallet.gr"],
        ["www.policywallet.gr@example.org", "app.policywallet.gr"],
    ])("keeps Stripe returns on an approved session host for %s", (host, expected) => {
        vi.stubEnv("VERCEL_ENV", "production")
        vi.stubEnv("INTELLIGENCE_STRIPE_KEY", "rk_" + "live_fixture")
        expect(intelligenceStripe(host)?.desk).toBe("https://" + expected + "/market-desk")
    })

    it("only opens public sales at the approved final EUR amount without reading customer data", async () => {
        expect(await intelligenceSalesOpen()).toBe(true)
        for (const amount of [4800, 5000]) {
            api.prices.retrieve.mockResolvedValue({ ...price, unit_amount: amount })
            expect(await intelligenceSalesOpen()).toBe(false)
            await expect(billingDestination(first, account, "checkout")).rejects.toThrow()
        }
        expect(api.customers.create).not.toHaveBeenCalled()
        expect(api.customers.retrieve).not.toHaveBeenCalled()
        expect(api.subscriptions.list).not.toHaveBeenCalled()
    })
    it("requires a matching tax registration for sales while preserving access to paid terms and cancellation", async () => {
        for (const entries of [
            [],
            [{ country: "GR", status: "expired", livemode: false }],
            [{ country: "GR", status: "active", livemode: true }],
            [{ country: "DE", status: "active", livemode: false }],
        ]) {
            api.tax.registrations.list.mockResolvedValue({ data: entries })
            expect(await intelligenceSalesOpen()).toBe(false)
            await expect(billingDestination(first, account, "checkout")).rejects.toThrow("CHECKOUT_UNAVAILABLE")
        }
        expect((await intelligenceBilling(user, account)).paid).toEqual(receipt)
        expect(await billingDestination(user, account, "manage")).toContain("billing.stripe.com")
    })
    it("refuses a different product, tax category or a shared or publicly accessible portal", async () => {
        for (const change of [{ is_default: true }, { metadata: {} }, { login_page: { enabled: true } }]) {
            api.billingPortal.configurations.retrieve.mockResolvedValueOnce({ ...portal, ...change })
            expect(await intelligenceSalesOpen()).toBe(false)
        }
        for (const change of [{ tax_code: null }, { tax_code: "other" }, { metadata: {} }, { active: false }]) {
            api.prices.retrieve.mockResolvedValueOnce({ ...price, product: { ...price.product, ...change } })
            expect(await intelligenceSalesOpen()).toBe(false)
        }
        api.tax.settings.retrieve.mockResolvedValue({ status: "pending", livemode: false })
        expect(await intelligenceSalesOpen()).toBe(false)
    })
    it("offers a server-priced monthly subscription and saves ownership before any hosted checkout", async () => {
        api.subscriptions.list.mockResolvedValue({ data: [] })
        expect(await intelligenceBilling(first, account)).toEqual({ amount: 4900, portal: false })
        const [a, b] = await Promise.all([1, 2].map(() => billingDestination(first, account, "checkout")))
        expect(a).toBe(b)
        expect(api.customers.create.mock.calls[0]).toEqual(api.customers.create.mock.calls[1])
        expect(admin.updateUserById).toHaveBeenCalledWith(user.id, { app_metadata: user.app_metadata })
        expect(admin.updateUserById.mock.invocationCallOrder[0]).toBeLessThan(sessions.create.mock.invocationCallOrder[0])
        expect(sessions.create.mock.calls[0]).toEqual(sessions.create.mock.calls[1])
        const [args, opts] = sessions.create.mock.calls[0]
        expect(opts.idempotencyKey).toContain(customer.id)
        expect(args).toMatchObject({
            customer: customer.id,
            mode: "subscription",
            adaptive_pricing: { enabled: false },
            automatic_tax: { enabled: true },
            ui_mode: "hosted_page",
            origin_context: "web",
            line_items: [{ price: price.id, quantity: 1 }],
            metadata: { account, service: SERVICE },
            subscription_data: { metadata: { account, service: SERVICE, declared_business_country: "GR" } },
        })
        expect(args.integration_identifier).toMatch(/^hosted_web_0001_[a-z]{8}$/)
        expect(args.metadata).not.toHaveProperty("userId")
        expect(args).not.toHaveProperty("payment_method_types")
        expect(args).not.toHaveProperty("allow_promotion_codes")
        expect(args.subscription_data).not.toHaveProperty("trial_period_days")
    })
    it.each(["linkedin", "brevo"] as const)("keeps %s attribution on the session and subscription", async channel => {
        api.subscriptions.list.mockResolvedValue({ data: [] })
        await billingDestination(first, account, "checkout", "www.policywallet.gr", channel)
        const [args] = sessions.create.mock.calls[0]
        expect(args.metadata).toMatchObject({ pw_campaign: "ii_agent_launch", pw_channel: channel })
        expect(args.subscription_data.metadata).toEqual(args.metadata)
        expect(args.line_items).toEqual([{ price: price.id, quantity: 1 }])
    })
    it("does not start a subscription if persisting customer ownership failed", async () => {
        admin.updateUserById.mockResolvedValue({ error: true })
        await expect(billingDestination(first, account, "checkout")).rejects.toThrow()
        expect(sessions.create).not.toHaveBeenCalled()
    })
    it("reuses abandoned checkouts and uses a new idempotency key after expiry", async () => {
        api.subscriptions.list.mockResolvedValue({ data: [] })
        const previous = {
            id: "cs_previous",
            automatic_tax: { enabled: true },
            currency: "eur",
            amount_total: 4900,
            url: "https://checkout.stripe.com/old",
            metadata: { service: SERVICE, account, price: price.id },
        }
        sessions.list.mockResolvedValueOnce({ data: [{ ...previous, status: "open" }] })
        expect(await billingDestination(user, account, "checkout")).toEqual(previous.url)
        expect(sessions.create).not.toHaveBeenCalled()
        sessions.list.mockResolvedValueOnce({ data: [{ ...previous, status: "expired" }] })
        await billingDestination(user, account, "checkout")
        expect(sessions.create.mock.calls[0][1].idempotencyKey).toContain(previous.id)
    })
    it.each(["active", "past_due", "unpaid", "incomplete", "paused", "trialing"])(
        "sends a second purchase to the portal when %s",
        async (status) => {
            api.subscriptions.list.mockResolvedValue({ data: [{ ...sub, status }] })
            expect(await billingDestination(user, account, "checkout")).toContain("billing.stripe.com")
            expect(api.billingPortal.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({ customer: customer.id, configuration: "bpc_test" }),
            )
            expect(sessions.create).not.toHaveBeenCalled()
            expect(Boolean((await intelligenceBilling(user, account)).paid)).toBe(status === "active")
        },
    )
    it.each([
        { active: false },
        { metadata: {} },
        { unit_amount: 0 },
        { unit_amount: 5000 },
        { unit_amount: 4800 },
        { currency: "usd" },
        { tax_behavior: "exclusive" },
        { recurring: { interval: "year" } },
        { livemode: true },
    ])("rejects mismatched prices %o", async (changes) => {
        api.prices.retrieve.mockResolvedValue({ ...price, ...changes })
        expect(await intelligenceBilling(first, account)).toEqual({ unavailable: true, portal: false })
        await expect(billingDestination(first, account, "checkout")).rejects.toThrow()
        expect(api.customers.create).not.toHaveBeenCalled()
    })
    it("requires self-service cancellation, invoices and payment changes before selling", async () => {
        api.billingPortal.configurations.retrieve.mockResolvedValue({
            ...portal,
            features: { ...portal.features, subscription_cancel: { enabled: false } },
        })
        expect(await intelligenceBilling(first, account)).toEqual({ unavailable: true, portal: false })
    })
    it("verifies the paid period and honors scheduled cancellation only until expiry", async () => {
        api.subscriptions.list.mockResolvedValue({ data: [{ ...sub, cancel_at_period_end: true }] })
        expect(await intelligenceBilling(user, account)).toEqual({ paid: receipt, portal: true, ending: true })
        expect(subscriptionPeriod(sub as unknown as Stripe.Subscription, binding, price.id, period.end)).toBeUndefined()
        expect(subscriptionPeriod(sub as unknown as Stripe.Subscription, binding, price.id, period.start)).toEqual(
            receipt,
        )
    })
    it.each([
        { amount_refunded: 4900 },
        { refunded: true },
        { disputed: true },
        { paid: false },
        { captured: false },
        { customer: "cus_wrong" },
        { livemode: true },
    ])("blocks invalid or reversed payments %o", async (changes) => {
        api.invoicePayments.list.mockResolvedValue(paid(changes))
        expect((await intelligenceBilling(user, account)).paid).toBeUndefined()
    })
    it.each([
        { customer: "cus_wrong" },
        { livemode: true },
        { metadata: { account: "other", service: SERVICE } },
        { pause_collection: {} },
        { latest_invoice: { ...sub.latest_invoice, amount_paid: 0 } },
        { latest_invoice: { ...sub.latest_invoice, amount_paid: 4700 } },
        { latest_invoice: { ...sub.latest_invoice, status: "open" } },
        { latest_invoice: { ...sub.latest_invoice, lines: { data: [] } } },
    ])("requires a matching invoice, account and service %o", async (changes) => {
        api.subscriptions.list.mockResolvedValue({ data: [{ ...sub, ...changes }] })
        expect((await intelligenceBilling(user, account)).paid).toBeUndefined()
    })
    it("repairs delayed webhooks, ignores stale success after revocation and fails closed on outages", async () => {
        const config = intelligenceStripe()!
        expect((await intelligenceBilling(user, account)).paid).toEqual(receipt)
        const stored = { insurance_intelligence_stripe: { ...receipt, customer: customer.id } }
        expect(admin.updateUserById).toHaveBeenCalledWith(user.id, { app_metadata: stored })
        const linked = { ...user, app_metadata: { ...user.app_metadata, ...stored } }
        admin.getUserById.mockResolvedValue({ data: { user: linked } })
        await processIntelligenceEvent(config, event)
        expect(admin.updateUserById).toHaveBeenCalledTimes(1)
        api.subscriptions.list.mockResolvedValue({ data: [] })
        await processIntelligenceEvent(config, event)
        expect(admin.updateUserById).toHaveBeenLastCalledWith(user.id, {
            app_metadata: { insurance_intelligence_stripe: null },
        })
        api.subscriptions.list.mockRejectedValue(new Error("network"))
        expect(await intelligenceBilling(linked, account)).toEqual({ portal: true, unavailable: true })
    })
    it("reconciles an accelerated renewal using only the bound Stripe test clock", async () => {
        const next = { start: period.end + 86400, end: period.end + 2592000 }
        const item = { ...sub.items.data[0], current_period_start: next.start, current_period_end: next.end }
        const bill = { ...sub.latest_invoice, lines: { data: [{ ...sub.latest_invoice.lines.data[0], period: next }] } }
        const renewal = { ...sub, items: { data: [item] }, latest_invoice: bill }
        api.subscriptions.list.mockResolvedValue({ data: [renewal] })
        expect((await intelligenceBilling(user, account)).paid).toBeUndefined()
        expect(api.testHelpers.testClocks.retrieve).not.toHaveBeenCalled()
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, test_clock: "clock_1" }] })
        const clock = { id: "clock_1", livemode: false, frozen_time: next.start }
        api.testHelpers.testClocks.retrieve.mockResolvedValue(clock)
        expect((await intelligenceBilling(user, account)).paid).toEqual({ ...receipt, ...next })
        expect(api.testHelpers.testClocks.retrieve).toHaveBeenCalledWith(clock.id)
        api.testHelpers.testClocks.retrieve.mockResolvedValue({ ...clock, frozen_time: next.end })
        expect((await intelligenceBilling(user, account)).paid).toBeUndefined()
        api.testHelpers.testClocks.retrieve.mockResolvedValue({ ...clock, livemode: true })
        expect((await intelligenceBilling(user, account)).unavailable).toBe(true)
        api.testHelpers.testClocks.retrieve.mockRejectedValue(new Error("clock unavailable"))
        expect((await intelligenceBilling(user, account)).unavailable).toBe(true)
    })
    it("never looks up a simulated time for live subscriptions", async () => {
        vi.stubEnv("VERCEL_ENV", "production")
        vi.stubEnv("INTELLIGENCE_STRIPE_KEY", "rk_" + "live_fixture")
        const liveBinding = { ...binding, live: true }
        const identity = { ...user, app_metadata: { insurance_intelligence_customer: liveBinding } }
        const future = { ...sub.items.data[0], current_period_start: period.end, current_period_end: period.end + 86400 }
        api.subscriptions.list.mockResolvedValue({
            data: [{ ...sub, livemode: true, test_clock: "clock_1", items: { data: [future] } }],
        })
        expect((await intelligenceBilling(identity, account)).paid).toBeUndefined()
        expect(api.subscriptions.list).toHaveBeenCalled()
        expect(api.testHelpers.testClocks.retrieve).not.toHaveBeenCalled()
        expect(admin.updateUserById).not.toHaveBeenCalled()
    })
    it("updates the stored receipt on a paid renewal and clears it only when the subscription ends", async () => {
        const previous = { ...receipt, customer: customer.id, invoice: "in_previous", end: period.start }
        const linked = { ...user, app_metadata: { ...user.app_metadata, insurance_intelligence_stripe: previous } }
        admin.getUserById.mockResolvedValue({ data: { user: linked } })
        const config = intelligenceStripe()!
        const renewal = { ...sub, test_clock: "clock_1" }
        api.testHelpers.testClocks.retrieve.mockResolvedValue({ id: "clock_1", livemode: false, frozen_time: now })
        api.subscriptions.list.mockResolvedValue({ data: [renewal] })
        await processIntelligenceEvent(config, event)
        const stored = { insurance_intelligence_stripe: { ...receipt, customer: customer.id } }
        expect(admin.updateUserById).toHaveBeenCalledWith(user.id, { app_metadata: stored })
        const renewed = { ...user, app_metadata: { ...user.app_metadata, ...stored } }
        admin.getUserById.mockResolvedValue({ data: { user: renewed } })
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, cancel_at: period.end, cancel_at_period_end: false }] })
        await processIntelligenceEvent(config, { ...event, type: "customer.subscription.updated" } as Stripe.Event)
        expect(admin.updateUserById).toHaveBeenCalledTimes(1)
        expect(await intelligenceBilling(renewed, account)).toMatchObject({ paid: receipt, ending: true })
        api.subscriptions.list.mockResolvedValue({ data: [] })
        await processIntelligenceEvent(config, { ...event, type: "customer.subscription.deleted" } as Stripe.Event)
        expect(admin.updateUserById).toHaveBeenLastCalledWith(user.id, {
            app_metadata: { insurance_intelligence_stripe: null },
        })
    })
    it("rejects cross-account management, webhook and deletion", async () => {
        api.customers.retrieve.mockResolvedValue({ ...customer, metadata: { ...customer.metadata, authId: "another" } })
        await expect(billingDestination(user, account, "manage")).rejects.toThrow()
        await expect(processIntelligenceEvent(intelligenceStripe()!, event)).rejects.toThrow()
        await expect(eraseIntelligenceCustomer(user, account)).rejects.toThrow()
        expect(api.customers.del).not.toHaveBeenCalled()
        expect(api.billingPortal.sessions.create).not.toHaveBeenCalled()
        expect(admin.updateUserById).not.toHaveBeenCalled()
    })
    it("ignores unpaid Checkout notifications instead of treating completion as settlement", async () => {
        const unpaid = {
            type: "checkout.session.completed",
            livemode: false,
            data: { object: { customer: customer.id, metadata: { service: SERVICE }, payment_status: "unpaid" } },
        }
        await processIntelligenceEvent(intelligenceStripe()!, unpaid as unknown as Stripe.Event)
        expect(api.customers.retrieve).not.toHaveBeenCalled()
        expect(admin.updateUserById).not.toHaveBeenCalled()
    })
    it("removes the linked customer during account erasure", async () => {
        await eraseIntelligenceCustomer(user, account)
        expect(api.customers.del).toHaveBeenCalledWith(customer.id)
    })
})

describe("continuity while Stripe prepares an automatic renewal", () => {
    const saved = { ...receipt, customer: customer.id }
    const identity = { ...user, app_metadata: { ...user.app_metadata, insurance_intelligence_stripe: saved } }
    const next = { start: period.end, end: period.end + 2592000 }
    const draft = {
        ...sub.latest_invoice,
        id: "in_2",
        status: "draft",
        billing_reason: "subscription_cycle",
        collection_method: "charge_automatically",
        auto_advance: true,
        amount_due: 4900,
        amount_remaining: 4900,
        amount_paid: 0,
        attempted: false,
        attempt_count: 0,
        lines: { data: [{ ...sub.latest_invoice.lines.data[0], period: next }] },
    }
    const renewal = {
        ...sub,
        collection_method: "charge_automatically",
        items: { data: [{ ...sub.items.data[0], current_period_start: next.start, current_period_end: next.end }] },
        test_clock: "clock_cycle",
        latest_invoice: draft,
    }
    const clock = { id: renewal.test_clock, livemode: false, frozen_time: next.start }
    beforeEach(() => {
        api.subscriptions.list.mockResolvedValue({ data: [renewal] })
        api.testHelpers.testClocks.retrieve.mockResolvedValue(clock)
        api.invoices.retrieve.mockResolvedValue(sub.latest_invoice)
        admin.getUserById.mockResolvedValue({ data: { user: identity } })
    })

    it.each(["draft", "open"])("keeps the previous receipt immutable during an unattempted %s renewal", async (status) => {
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, latest_invoice: { ...draft, status } }] })
        await processIntelligenceEvent(intelligenceStripe()!, { ...event, type: "customer.subscription.updated" } as Stripe.Event)
        expect(await intelligenceBilling(identity, account)).toEqual({ renewing: true, portal: true })
        expect(api.invoices.retrieve).toHaveBeenCalledWith(saved.invoice)
        expect(admin.updateUserById).not.toHaveBeenCalled()
        expect(await billingDestination(identity, account, "checkout")).toContain("billing.stripe.com")
        expect(sessions.create).not.toHaveBeenCalled()
    })
    it("does not grant a first purchase or allow the waiting window to slide", async () => {
        expect((await intelligenceBilling(user, account)).renewing).toBeUndefined()
        api.testHelpers.testClocks.retrieve.mockResolvedValue({ ...clock, frozen_time: next.start + 86399 })
        expect((await intelligenceBilling(identity, account)).renewing).toBe(true)
        api.testHelpers.testClocks.retrieve.mockResolvedValue({ ...clock, frozen_time: next.start + 86400 })
        expect((await intelligenceBilling(identity, account)).renewing).toBeUndefined()
    })
    it.each([
        { billing_reason: "subscription_create" }, { status: "void" }, { amount_remaining: 2000 }, { attempted: true },
        { attempt_count: 1 }, { auto_advance: false }, { collection_method: "send_invoice" },
        { last_finalization_error: { code: "invoice_error" } },
    ])("refuses an unsafe or attempted renewal %o", async (change) => {
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, latest_invoice: { ...draft, ...change } }] })
        expect((await intelligenceBilling(identity, account)).renewing).toBeUndefined()
    })
    it.each([{ status: "past_due" }, { status: "paused" }, { cancel_at_period_end: true }, { cancel_at: next.end }])(
        "refuses an ineligible subscription %o", async (change) => {
            api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, ...change }] })
            expect((await intelligenceBilling(identity, account)).renewing).toBeUndefined()
        },
    )
    it.each([{ customer: "cus_other" }, { subscription: "sub_other" }, { end: next.start - 1 }, { invoice: "in_other" }])(
        "requires an adjacent, matching receipt %o", async (change) => {
            const other = { ...user, app_metadata: { ...user.app_metadata, insurance_intelligence_stripe: { ...saved, ...change } } }
            expect((await intelligenceBilling(other, account)).renewing).toBeUndefined()
        },
    )
    it("rejects refunded, disputed and unverifiable previous payments", async () => {
        for (const change of [{ disputed: true }, { refunded: true }, { amount_refunded: 4900 }]) {
            api.invoicePayments.list.mockResolvedValue(paid(change))
            expect((await intelligenceBilling(identity, account)).renewing).toBeUndefined()
        }
        api.invoices.retrieve.mockRejectedValue(new Error("network"))
        expect(await intelligenceBilling(identity, account)).toEqual({ unavailable: true, portal: true })
    })
    it("ends access on failure and handles a subsequent successful payment without a second checkout", async () => {
        const config = intelligenceStripe()!
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, status: "past_due" }] })
        await processIntelligenceEvent(config, { ...event, type: "invoice.payment_failed" } as Stripe.Event)
        expect(admin.updateUserById).toHaveBeenLastCalledWith(user.id, { app_metadata: { insurance_intelligence_stripe: null } })
        const bill = { ...draft, status: "paid", amount_paid: 4900, amount_remaining: 0, attempted: true }
        api.subscriptions.list.mockResolvedValue({ data: [{ ...renewal, latest_invoice: bill }] })
        api.invoicePayments.list.mockResolvedValue({ data: [{ ...paid().data[0], invoice: draft.id }] })
        admin.getUserById.mockResolvedValue({ data: { user } })
        await processIntelligenceEvent(config, event)
        const renewed = { ...saved, ...next, invoice: draft.id }
        expect(admin.updateUserById).toHaveBeenLastCalledWith(user.id, { app_metadata: { insurance_intelligence_stripe: renewed } })
        expect(sessions.create).not.toHaveBeenCalled()
    })
})
