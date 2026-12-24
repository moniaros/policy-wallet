/** What a paying customer is told in writing (lib/billing/subscription-notices.ts). */
import { beforeEach, describe, expect, it, vi } from "vitest"
import type Stripe from "stripe"

const m = vi.hoisted(() => ({ rows: vi.fn(), retrieve: vi.fn(), emit: vi.fn(), mode: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { subscription: { findMany: m.rows } } }))
vi.mock("@/lib/stripe", () => ({ stripe: { subscriptions: { retrieve: m.retrieve } } }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: m.emit }))
vi.mock("@/lib/pricing/stripe-mode", () => ({ configuredStripeMode: m.mode }))
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }))

import { announceUpcomingCharges, notifySubscriptionStarted, startedNotice } from "@/lib/billing/subscription-notices"
import { getEventDefinition } from "@/lib/notifications/registry"
import { notificationActionPath } from "@/lib/notifications/links"

const now = new Date("2099-01-10T09:00:00Z")
const sec = (iso: string) => Date.parse(iso) / 1000
const sub = (over: object = {}, price: object = {}) => ({
    id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: false,
    current_period_start: sec("2098-01-20T10:00:00Z"), current_period_end: sec("2099-01-20T10:00:00Z"),
    items: { has_more: false, data: [{ quantity: 1, price: { currency: "eur", unit_amount: 7900, recurring: { interval: "year", interval_count: 1 }, ...price } }] },
    ...over,
}) as unknown as Stripe.Subscription

beforeEach(() => {
    vi.resetAllMocks()
    m.mode.mockReturnValue("live")
    m.emit.mockResolvedValue({ delivered: ["email"], failed: [] })
    m.rows.mockResolvedValue([{ userId: "u1", stripeSubscriptionId: "sub_1", plan: { displayName: "Family" } }])
})

describe("purchase confirmation", () => {
    it("states the price paid, the next charge, how to stop and the right to withdraw", async () => {
        await notifySubscriptionStarted("u1", { displayName: "Family", planType: "policyholder" }, sub())
        const sent = m.emit.mock.calls[0][0]
        expect(sent).toMatchObject({ event: "subscription_started", dedupeKey: "subscription_started:sub_1" })
        for (const part of ["79", "τον χρόνο", "20 Ιανουαρίου 2099", "διακόψετε την ανανέωση", "14 ημέρες"]) expect(sent.message.el).toContain(part)
        for (const part of ["79", "a year", "20 January 2099", "stop renewal", "14 days"]) expect(sent.message.en).toContain(part)
    })

    it("a trial says when it ends and what follows, not that something was paid", () => {
        const { message } = startedNotice({
            plan: "Family", consumer: true, renews: true, end: now,
            rate: { amountEur: 8.99, period: "monthly", trial: { endsAt: "2099-01-20T10:00:00Z", renewing: true } },
        })
        expect(message.en).toMatch(/^Your free trial ends on 20 January 2099/)
        expect(message.en).toContain("To avoid the charge, stop renewal before the trial ends")
    })

    it("gives no figure when the price is not one plain figure, and no consumer right to a professional", async () => {
        await notifySubscriptionStarted("u1", { displayName: "Agent Pro", planType: "agent" }, sub({ discounts: ["di_1"] }))
        const { message } = m.emit.mock.calls[0][0]
        expect(message.en).not.toMatch(/€|14 days/)
        expect(message.en).toContain("20 January 2099")
    })
})

describe("upcoming charge", () => {
    it("announces a yearly renewal once per period end", async () => {
        m.retrieve.mockResolvedValue(sub())
        expect(await announceUpcomingCharges(now)).toEqual({ sent: 1, failed: 0 })
        expect(m.emit.mock.calls[0][0]).toMatchObject({ event: "upcoming_charge", dedupeKey: `upcoming_charge:sub_1:${Date.parse("2099-01-20T10:00:00Z")}` })
        expect(m.emit.mock.calls[0][0].title.en).toBe("Your yearly subscription renews on 20 January 2099")
    })

    it.each([
        ["renewal was stopped at Stripe", { cancel_at_period_end: true }],
        ["it already ended", { status: "canceled" }],
    ])("says nothing when %s", async (_, over) => {
        m.retrieve.mockResolvedValue(sub(over))
        expect(await announceUpcomingCharges(now)).toEqual({ sent: 0, failed: 0 })
        expect(m.emit).not.toHaveBeenCalled()
    })

    it("one unreadable subscription does not stop the rest", async () => {
        m.rows.mockResolvedValue([1, 2].map((n) => ({ userId: `u${n}`, stripeSubscriptionId: `sub_${n}`, plan: { displayName: "Family" } })))
        m.retrieve.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(sub())
        expect(await announceUpcomingCharges(now)).toEqual({ sent: 1, failed: 1 })
    })

    it("does nothing without a payment provider", async () => {
        m.mode.mockReturnValue("unconfigured")
        await announceUpcomingCharges(now)
        expect(m.rows).not.toHaveBeenCalled()
    })
})

it("every billing message is transactional, goes by email and opens the subscription page", () => {
    for (const event of ["subscription_started", "renewal_stopped", "upcoming_charge", "payment_failed", "subscription_expired"]) {
        expect(getEventDefinition(event)).toMatchObject({ transactional: true, status: "live", channels: expect.arrayContaining(["email"]) })
    }
    expect(notificationActionPath("subscription", "sub_1")).toBe("/account/plan")
})
