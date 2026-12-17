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
