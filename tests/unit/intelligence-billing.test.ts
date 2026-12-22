// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type Stripe from "stripe-intelligence"

const api = vi.hoisted(() => ({
    customers: { create: vi.fn(), retrieve: vi.fn(), del: vi.fn() },
    prices: { retrieve: vi.fn() },
    subscriptions: { list: vi.fn() },
    checkout: { sessions: { list: vi.fn(), create: vi.fn() } },
    billingPortal: { configurations: { retrieve: vi.fn() }, sessions: { create: vi.fn() } },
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
    livemode: false,
    active: true,
    currency: "eur",
    unit_amount: 2500,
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
        amount_paid: 2500,
        amount_remaining: 0,
        customer: customer.id,
        parent: { subscription_details: { subscription: "sub_1" } },
        lines: { data: [{ pricing: { price_details: { price: price.id } }, period, amount: 2500 }] },
    },
}
const receipt = { subscription: sub.id, invoice: "in_1", ...period }
const charge = {
    livemode: false,
    customer: customer.id,
    paid: true,
    captured: true,
    amount_captured: 2500,
    amount_refunded: 0,
    currency: "eur",
}
const paid = (changes = {}) => ({
    data: [
        {
            livemode: false,
            invoice: "in_1",
            status: "paid",
            amount_paid: 2500,
            payment: {
                type: "payment_intent",
                payment_intent: { status: "succeeded", latest_charge: { ...charge, ...changes } },
            },
        },
    ],
})
const portal = {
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
    it("offers a server-priced monthly subscription and saves ownership before any hosted checkout", async () => {
        api.subscriptions.list.mockResolvedValue({ data: [] })
        expect(await intelligenceBilling(first, account)).toEqual({ amount: 2500, portal: false })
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
            ui_mode: "hosted",
            origin_context: "web",
            line_items: [{ price: price.id, quantity: 1 }],
            metadata: { account, service: SERVICE },
            subscription_data: { metadata: { account, service: SERVICE } },
        })
        expect(args.integration_identifier).toMatch(/^hosted_web_0001_[a-z]{8}$/)
        expect(args.metadata).not.toHaveProperty("userId")
        expect(args).not.toHaveProperty("payment_method_types")
        expect(args).not.toHaveProperty("allow_promotion_codes")
        expect(args.subscription_data).not.toHaveProperty("trial_period_days")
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
        { amount_refunded: 2500 },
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
    it("rejects cross-account management, webhook and deletion", async () => {
        api.customers.retrieve.mockResolvedValue({ ...customer, metadata: { ...customer.metadata, authId: "another" } })
        await expect(billingDestination(user, account, "manage")).rejects.toThrow()
        await expect(processIntelligenceEvent(intelligenceStripe()!, event)).rejects.toThrow()
        await expect(eraseIntelligenceCustomer(user, account)).rejects.toThrow()
        expect(api.customers.del).not.toHaveBeenCalled()
        expect(api.billingPortal.sessions.create).not.toHaveBeenCalled()
        expect(admin.updateUserById).not.toHaveBeenCalled()
    })
    it("removes the linked customer during account erasure", async () => {
        await eraseIntelligenceCustomer(user, account)
        expect(api.customers.del).toHaveBeenCalledWith(customer.id)
    })
})
