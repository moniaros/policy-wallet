import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * createCheckoutSession must charge the DB plan row's admin-managed values:
 * annual_price / trial_days win over the code fallbacks, and isActive=false
 * blocks new checkouts entirely.
 */

const planFindUnique = vi.fn()
const existingSubscription = vi.fn()
const userFindUnique = vi.fn()
vi.mock('@/lib/db', () => ({
    db: {
        subscription: { findFirst: (...args: unknown[]) => existingSubscription(...args) },
        plan: { findUnique: (...args: unknown[]) => planFindUnique(...args) },
        user: { findUnique: (...args: unknown[]) => userFindUnique(...args) },
        // Nobody here has had a trial: tests/unit/free-offers-once-per-person.test.ts covers those who have.
        activityLog: { findFirst: async () => null, findMany: async () => [], create: async () => ({}) },
    },
}))

const sessionCreate = vi.fn()
vi.mock('@/lib/stripe', () => ({
    stripe: { checkout: { sessions: { create: (...args: unknown[]) => sessionCreate(...args) } } },
}))

import { createCheckoutSession } from '@/lib/billing'
import { DEFAULT_ANNUAL_PRICE_BY_PLAN } from '@/lib/pricing/plan-defaults'

function plan(overrides: Record<string, unknown> = {}) {
    return {
        id: 'ph-pro',
        planType: 'policyholder',
        name: 'Pro',
        displayName: 'PolicyWallet Plus',
        price: 7.99,
        annualPrice: 79,
        trialDays: 14,
        isActive: true,
        ...overrides,
    }
}

afterEach(() => vi.unstubAllEnvs())

beforeEach(() => {
    vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", undefined)
    // These cases exercise checkout itself, so they state a deployment that can
    // take money. Without it `publicCheckoutAvailability()` reads an absent
    // STRIPE_SECRET_KEY as `unconfigured` and createCheckoutSession refuses —
    // correctly (lib/pricing/stripe-mode.ts), but for a reason unrelated to
    // what these assert.
    process.env.STRIPE_SECRET_KEY = "sk_test_fixture"
    vi.stubEnv("AUTH_SECRET", "test-secret")

    planFindUnique.mockReset()
    userFindUnique.mockReset()
    sessionCreate.mockReset()
    userFindUnique.mockResolvedValue({ email: 'user@example.com' })
    sessionCreate.mockResolvedValue({ id: 'cs_test', url: 'https://stripe.test/session' })
})

function createdSessionArg() {
    return sessionCreate.mock.calls[0][0] as {
        line_items: Array<{ price_data: { unit_amount: number; recurring: { interval: string } } }>
        subscription_data?: { trial_period_days: number }
    }
}

describe('createCheckoutSession × admin-managed plan row', () => {
    it('monthly charges the DB monthly price', async () => {
        planFindUnique.mockResolvedValue(plan())
        await createCheckoutSession('user-1', 'ph-pro', 'monthly')
        expect(createdSessionArg().line_items[0].price_data.unit_amount).toBe(799)
    })

    it('annual charges the row annual_price when set (admin edit wins)', async () => {
        planFindUnique.mockResolvedValue(plan({ annualPrice: 89 }))
        await createCheckoutSession('user-1', 'ph-pro', 'annual')
        const arg = createdSessionArg()
        expect(arg.line_items[0].price_data.unit_amount).toBe(8900)
        expect(arg.line_items[0].price_data.recurring.interval).toBe('year')
    })

    it('annual falls back to the code map when the column is null', async () => {
        planFindUnique.mockResolvedValue(plan({ annualPrice: null }))
        await createCheckoutSession('user-1', 'ph-pro', 'annual')
        expect(createdSessionArg().line_items[0].price_data.unit_amount).toBe(
            DEFAULT_ANNUAL_PRICE_BY_PLAN['ph-pro'] * 100
        )
    })

    it('annual falls back to 12× monthly for a plan in neither source', async () => {
        planFindUnique.mockResolvedValue(
            plan({ id: 'ph-custom', annualPrice: null, price: 5 })
        )
        await createCheckoutSession('user-1', 'ph-custom', 'annual')
        expect(createdSessionArg().line_items[0].price_data.unit_amount).toBe(6000)
    })

    it('trial comes from the row; an admin-set 0 genuinely removes it', async () => {
        planFindUnique.mockResolvedValue(plan({ trialDays: 7 }))
        await createCheckoutSession('user-1', 'ph-pro', 'monthly')
        expect(createdSessionArg().subscription_data).toEqual({ trial_period_days: 7 })

        sessionCreate.mockClear()
        planFindUnique.mockResolvedValue(plan({ trialDays: 0 }))
        await createCheckoutSession('user-1', 'ph-pro', 'monthly')
        expect(createdSessionArg().subscription_data).toBeUndefined()
    })

    it('legacy rows without the column fall back to the trial map', async () => {
        planFindUnique.mockResolvedValue(plan({ trialDays: undefined }))
        await createCheckoutSession('user-1', 'ph-pro', 'monthly')
        expect(createdSessionArg().subscription_data).toEqual({ trial_period_days: 14 })
    })

    it('isActive=false blocks new checkouts', async () => {
        planFindUnique.mockResolvedValue(plan({ isActive: false }))
        await expect(createCheckoutSession('user-1', 'ph-pro', 'monthly')).rejects.toThrow(
            /not purchasable/
        )
        expect(sessionCreate).not.toHaveBeenCalled()
    })

    it('legacy rows without isActive still check out (mock/pre-migration safety)', async () => {
        planFindUnique.mockResolvedValue(plan({ isActive: undefined }))
        await createCheckoutSession('user-1', 'ph-pro', 'monthly')
        expect(sessionCreate).toHaveBeenCalled()
    })
})

it('refuses another checkout for a subscribed customer even if they select a new billing period', async () => {
    planFindUnique.mockResolvedValue(plan())
    existingSubscription.mockResolvedValueOnce({ id: 'existing' })
    await expect(createCheckoutSession('user-1', 'ph-pro', 'annual')).rejects.toThrow('SUBSCRIPTION_EXISTS')
    expect(existingSubscription).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: 'user-1', planId: 'ph-pro', status: { in: ['active', 'past_due'] }, stripeSubscriptionId: { not: null } },
    }))
    expect(sessionCreate).not.toHaveBeenCalled()
})

describe("inclusive tax for individual subscriptions", () => {
    it("keeps the annual price and trial while leaving the tax split for the invoice", async () => {
        vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", "txcd_10103000")
        planFindUnique.mockResolvedValue(plan())
        const result = await createCheckoutSession("user-1", "ph-pro", "annual")
        expect(result).toMatchObject({ amount: null, vatAmount: null, total: 79 })
        expect(createdSessionArg()).toMatchObject({
            automatic_tax: { enabled: true },
            billing_address_collection: "required",
            subscription_data: { trial_period_days: 14 },
            line_items: [{ price_data: {
                unit_amount: 7900, tax_behavior: "inclusive", product_data: { tax_code: "txcd_10103000" },
                recurring: { interval: "year" },
            } }],
        })
        expect(createdSessionArg()).not.toHaveProperty("payment_method_types")
    })

    it.each(["unset", "agent"])("leaves %s checkout unchanged", async mode => {
        if (mode === "agent") vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", "txcd_10103000")
        planFindUnique.mockResolvedValue(plan({ planType: mode === "agent" ? mode : "policyholder" }))
        userFindUnique.mockResolvedValue({ email: "user@example.com", roles: mode === "agent" ? "agent" : "policyholder" })
        await createCheckoutSession("user-1", mode === "agent" ? "agent-pro" : "ph-pro")
        expect(createdSessionArg()).not.toHaveProperty("automatic_tax")
        expect(createdSessionArg().line_items[0].price_data).not.toHaveProperty("tax_behavior")
    })

    it("refuses a malformed product code before contacting Stripe", async () => {
        vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", "invalid")
        planFindUnique.mockResolvedValue(plan())
        await expect(createCheckoutSession("user-1", "ph-pro")).rejects.toThrow("Invalid policyholder tax code")
        expect(sessionCreate).not.toHaveBeenCalled()
    })
})

describe("what the pricing screens never offer, the server refuses", () => {
    it("a contact-only plan and a professional plan on a personal account open no checkout", async () => {
        planFindUnique.mockResolvedValue(plan({ id: "agent-agency", planType: "agent" }))
        userFindUnique.mockResolvedValue({ email: "a@example.com", roles: "agent" })
        await expect(createCheckoutSession("user-1", "agent-agency")).rejects.toThrow("not purchasable")
        planFindUnique.mockResolvedValue(plan({ id: "agent-pro", planType: "agent" }))
        userFindUnique.mockResolvedValue({ email: "a@example.com", roles: "policyholder" })
        await expect(createCheckoutSession("user-1", "agent-pro")).rejects.toThrow("not purchasable")
        expect(sessionCreate).not.toHaveBeenCalled()

        userFindUnique.mockResolvedValue({ email: "a@example.com", roles: "agent,policyholder" })
        await createCheckoutSession("user-1", "agent-pro")
        expect(sessionCreate).toHaveBeenCalledTimes(1)
    })
})

describe("one person, one Stripe customer", () => {
    beforeEach(() => planFindUnique.mockResolvedValue(plan()))

    it("a first purchase goes by email, a later one as the same customer", async () => {
        await createCheckoutSession("user-1", "ph-pro")
        expect(sessionCreate.mock.calls[0][0]).toMatchObject({ customer_email: "user@example.com" })
        expect(sessionCreate.mock.calls[0][0]).not.toHaveProperty("customer")

        userFindUnique.mockResolvedValue({ email: "user@example.com", stripeCustomerId: "cus_1" })
        await createCheckoutSession("user-1", "ph-pro")
        expect(sessionCreate.mock.calls[1][0]).toMatchObject({ customer: "cus_1" })
        // Stripe refuses a session that names both.
        expect(sessionCreate.mock.calls[1][0]).not.toHaveProperty("customer_email")
    })

    it("with automatic tax the address collected is saved on that customer (Stripe requires it)", async () => {
        vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", "txcd_10000000")
        userFindUnique.mockResolvedValue({ email: "user@example.com", stripeCustomerId: "cus_1" })
        await createCheckoutSession("user-1", "ph-pro")
        expect(sessionCreate.mock.calls[0][0]).toMatchObject({ customer: "cus_1", customer_update: { address: "auto" } })
    })

    it("a customer Stripe no longer has falls back to email; any other failure is not retried", async () => {
        userFindUnique.mockResolvedValue({ email: "user@example.com", stripeCustomerId: "cus_gone" })
        sessionCreate.mockRejectedValueOnce(Object.assign(new Error("No such customer"), { code: "resource_missing" }))
        await createCheckoutSession("user-1", "ph-pro")
        expect(sessionCreate.mock.calls[1][0]).toMatchObject({ customer_email: "user@example.com" })

        sessionCreate.mockReset().mockRejectedValue(new Error("rate limited"))
        await expect(createCheckoutSession("user-1", "ph-pro")).rejects.toThrow("rate limited")
        expect(sessionCreate).toHaveBeenCalledTimes(1)
    })
})
