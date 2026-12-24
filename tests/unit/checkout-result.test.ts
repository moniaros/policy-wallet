import { beforeEach, describe, expect, it, vi } from "vitest"
import { checkoutResult } from "@/lib/billing/checkout-result"

const mocks = vi.hoisted(() => ({
    retrieve: vi.fn(), fulfill: vi.fn(), subscription: vi.fn(), tokens: vi.fn(), report: vi.fn(),
}))
vi.mock("@/lib/billing", () => ({ fulfillCheckoutSession: mocks.fulfill }))
vi.mock("@/lib/pricing/stripe-mode", () => ({ configuredStripeMode: () => "test" }))
vi.mock("@/lib/stripe", () => ({ stripe: { checkout: { sessions: { retrieve: mocks.retrieve } } } }))
vi.mock("@/lib/db", () => ({ db: {
    subscription: { findFirst: mocks.subscription },
    tokenPurchase: { findFirst: mocks.tokens },
    reportUnlockPurchase: { findFirst: mocks.report },
} }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))

const id = "cs_test_checkout"
const session = {
    id, status: "complete", mode: "subscription", payment_status: "paid",
    subscription: { id: "sub_1" }, metadata: { userId: "owner", planId: "ph-pro", feature: "full_ai_policy_analysis" },
}
const granted = { currentPeriodEnd: new Date("2027-01-24T10:00:00Z"), autoRenew: true, plan: { displayName: "Family" } }
const result = () => checkoutResult("owner", id)

describe("checkout confirmation for the current purchase", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        mocks.retrieve.mockResolvedValue(session)
    })

    it.each([
        { status: "open" }, { status: "expired" }, { metadata: { userId: "other" } },
        { subscription: null }, { id: "cs_test_other" }, { metadata: null },
        { mode: "payment", metadata: { userId: "owner", tokensPurchased: "5invalid" } },
    ])("does not grant or claim an unverified purchase %o", async override => {
        mocks.retrieve.mockResolvedValue({ ...session, ...override })
        expect(await result()).toEqual({ state: "unverified" })
        expect(mocks.fulfill).not.toHaveBeenCalled()
    })

    it("reserves processing for a complete but unpaid checkout", async () => {
        mocks.retrieve.mockResolvedValueOnce({ ...session, payment_status: "unpaid" })
        expect(await result()).toEqual({ state: "pending" })
        expect(mocks.fulfill).not.toHaveBeenCalled()
        mocks.subscription.mockResolvedValue(granted)
        expect(await result()).toMatchObject({ state: "subscription", planId: "ph-pro" })
        expect(mocks.subscription).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId: "owner", planId: "ph-pro", stripeSubscriptionId: "sub_1", status: "active", currentPeriodEnd: { gt: expect.any(Date) } },
        }))
    })

    it("never promises access if fulfillment was a no-op on a cancelled subscription", async () => {
        mocks.subscription.mockResolvedValue(null)
        expect(await result()).toEqual({ state: "unverified" })
    })

    it("accepts a verified trial with a matching subscription", async () => {
        mocks.retrieve.mockResolvedValueOnce({ ...session, subscription: "sub_1", payment_status: "no_payment_required" })
        mocks.subscription.mockResolvedValue(granted)
        expect(await result()).toEqual({
            state: "subscription", planId: "ph-pro", feature: "full_ai_policy_analysis",
            planName: "Family", renewsAt: "2027-01-24T10:00:00.000Z",
        })
    })

    it.each([
        ["tokens", { tokensPurchased: "50" }],
        ["report", { type: "report_unlock", policyId: "p1" }],
    ] as const)("checks the exact completed %s purchase even after webhook replay", async (state, metadata) => {
        mocks.retrieve.mockResolvedValue({ ...session, mode: "payment", metadata: { userId: "owner", ...metadata } })
        mocks[state].mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "row" })
        expect(await result()).toEqual({ state: "unverified" })
        expect(await result()).toEqual({ state })
        expect(mocks[state]).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ stripeSessionId: id, userId: "owner", status: "completed" }),
        }))
        expect(mocks.subscription).not.toHaveBeenCalled()
    })

    it("does not show success on a provider failure", async () => {
        mocks.retrieve.mockRejectedValue(new Error("timeout"))
        expect(await result()).toEqual({ state: "unverified" })
    })
})

it("only shows a verified trial for the customer on the completed session", async () => {
    const trial_end = Math.floor(Date.now() / 1000) + 2400
    const subscription = {
        id: "sub_1", status: "trialing", customer: "cus_owner", trial_end, cancel_at_period_end: false,
        items: { data: [{ quantity: 1, price: { currency: "eur", unit_amount: 7900, recurring: { interval: "year", interval_count: 1 } } }] },
    }
    mocks.subscription.mockResolvedValue(granted)
    mocks.retrieve.mockResolvedValueOnce({ ...session, subscription, customer: "cus_owner" })
        .mockResolvedValueOnce({ ...session, subscription, customer: "cus_other" })
    expect(await result()).toMatchObject({
        state: "subscription", trialRate: {
            amountEur: 79, period: "annual", trial: { renewing: true, endsAt: new Date(trial_end * 1000).toISOString() },
        },
    })
    expect(mocks.retrieve).toHaveBeenCalledWith(id, { expand: ["subscription"] })
    expect(await result()).not.toHaveProperty("trialRate")
})
