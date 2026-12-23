import { beforeEach, expect, it, vi } from "vitest"

const S = vi.hoisted(() => ({ account: {} as any, endpoints: [] as any[], portal: {} as any, tax: "active", env: {} as any }))
vi.mock("@/lib/env", () => ({ env: S.env }))
vi.mock("@/lib/seo/site", () => ({ getSiteOrigin: () => "https://www.policywallet.gr" }))
vi.mock("@/lib/stripe", () => ({
    stripe: {
        accounts: { retrieveCurrent: async () => S.account },
        webhookEndpoints: { list: async () => ({ data: S.endpoints }) },
        billingPortal: { configurations: { list: async () => ({ data: [S.portal] }), retrieve: async () => S.portal } },
        tax: { settings: { retrieve: async () => { if (S.tax === "forbidden") throw new Error("no permission"); return { status: S.tax } } } },
    },
}))

import { REQUIRED_WEBHOOK_EVENTS, runStripeOpeningChecks } from "@/lib/services/ops/stripe-opening-check"

const warned = async () => (await runStripeOpeningChecks()).filter((c) => c.status === "warn").map((c) => c.id)

beforeEach(() => {
    S.account = { charges_enabled: true, payouts_enabled: true, settings: { payments: { statement_descriptor: "POLICYWALLET" } } }
    S.endpoints = [{ url: "https://www.policywallet.gr/api/v1/billing/webhook", status: "enabled", enabled_events: [...REQUIRED_WEBHOOK_EVENTS] }]
    S.portal = { active: true, features: { subscription_cancel: { enabled: true, mode: "at_period_end" } } }
    S.tax = "active"
    S.env.STRIPE_POLICYHOLDER_TAX_CODE = "txcd_10103000"
})

it("passes only when Stripe says every part is ready", async () => {
    expect(await warned()).toEqual([])
})

it("names each part that is not", async () => {
    S.account = { charges_enabled: false, payouts_enabled: true, settings: { payments: { statement_descriptor: "AGENTRISE PLATFORM" } } }
    S.endpoints[0].enabled_events = ["checkout.session.completed"]
    S.portal.features.subscription_cancel.mode = "immediately"
    S.env.STRIPE_POLICYHOLDER_TAX_CODE = ""
    expect(await warned()).toEqual(["stripe_account", "stripe_statement_name", "stripe_webhook", "stripe_cancellation", "stripe_consumer_vat"])
})

it("another product's webhook on the same account does not count", async () => {
    S.endpoints[0].url = "https://app.policywallet.gr/api/v1/billing/intelligence/webhook"
    expect(await warned()).toEqual(["stripe_webhook"])
})

it("what cannot be read is never reported as ready", async () => {
    S.tax = "forbidden"
    expect(await warned()).toEqual(["stripe_consumer_vat"])
})
