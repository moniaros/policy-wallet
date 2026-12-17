import { describe, expect, it, vi } from "vitest"
import { subscriptionRate } from "@/lib/billing/subscription-rate"

const retrieve = vi.hoisted(() => vi.fn())
vi.mock("@/lib/stripe", () => ({ stripe: { subscriptions: { retrieve } } }))
vi.mock("@/lib/pricing/stripe-mode", () => ({ configuredStripeMode: () => "test" }))

const contract = (interval: string, unit_amount: number) => ({
    id: "sub_owned", customer: { id: "cus_owned" }, status: "trialing",
    items: { data: [{ quantity: 1, price: { currency: "eur", unit_amount, recurring: { interval, interval_count: 1 } } }] },
})
const read = () => subscriptionRate("sub_owned", "cus_owned")

describe("settings use the subscriber's price", () => {
    it("keeps the original annual rate even during a short trial", async () => {
        retrieve.mockResolvedValueOnce(contract("year", 6900))
        expect(await read()).toEqual({ amountEur: 69, period: "annual" })
    })
    it("shows a real monthly rate including cents", async () => {
        retrieve.mockResolvedValueOnce({ ...contract("month", 499), status: "active", customer: "cus_owned" })
        expect(await read()).toEqual({ amountEur: 4.99, period: "monthly" })
    })
    it.each([{ customer: "cus_other" }, { id: "sub_other" }, { status: "canceled" }, { discounts: ["coupon"] }])(
        "omits unverifiable prices (%o)", async fields => {
            retrieve.mockResolvedValueOnce({ ...contract("month", 499), ...fields })
            expect(await read()).toBeNull()
        })
    it("keeps account settings available when the provider is down", async () => {
        retrieve.mockRejectedValueOnce(new Error("timeout"))
        expect(await read()).toBeNull()
    })
})

describe("trial conversion", () => {
    const trial_end = Math.floor(Date.now() / 1000) + 3600
    it.each([
        [false, null, true, trial_end],
        [true, null, false, trial_end],
        [false, trial_end - 600, false, trial_end - 600],
        [false, trial_end + 600, true, trial_end],
    ] as const)("checks cancellation flag %s and scheduled end %s", async (cancel_at_period_end, cancel_at, renewing, end) => {
        retrieve.mockResolvedValueOnce({ ...contract("year", 7900), cancel_at_period_end, cancel_at, trial_end })
        expect(await read()).toEqual({
            amountEur: 79, period: "annual", trial: { renewing, endsAt: new Date(end * 1000).toISOString() },
        })
    })
    it("never revives a trial after conversion", async () => {
        retrieve.mockResolvedValueOnce({ ...contract("month", 499), status: "active", trial_end, cancel_at_period_end: false })
        expect(await read()).not.toHaveProperty("trial")
    })
})
