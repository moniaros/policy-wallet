// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { randomBytes } from "node:crypto"
import Stripe from "stripe-intelligence"

const setup = vi.hoisted(() => ({ sync: vi.fn(), config: vi.fn(), once: vi.fn() }))
vi.mock("@/lib/api-guard", () => ({
    withApiGuard: (policy: any, handler: any) => (req: Request) => policy.auth.verify({ req }) ?? handler({ req }),
}))
vi.mock("@/lib/api-utils", () => ({
    createApiResponse: (body: unknown) => Response.json(body),
    createApiError: (_: string, message: string, status: number) => Response.json({ message }, { status }),
}))
vi.mock("@/lib/intelligence/billing", () => ({ intelligenceStripe: setup.config, processIntelligenceEvent: setup.sync }))
vi.mock("@/lib/services/billing/webhook-idempotency", () => ({ processWebhookEventOnce: setup.once }))
import { POST } from "@/app/api/v1/billing/intelligence/webhook/route"

const sdk = new Stripe("rk_" + "test_fixture")
const webhook = randomBytes(32).toString("hex")
const config = { stripe: sdk, webhook, live: false }
const invoice = {
    id: "evt_123",
    object: "event",
    type: "invoice.paid",
    livemode: false,
    data: { object: { customer: "cus_123" } },
}
function deliver(event: typeof invoice, options: { alter?: boolean; age?: number; unsigned?: boolean } = {}) {
    const payload = JSON.stringify(event)
    const signature = sdk.webhooks.generateTestHeaderString({
        payload,
        secret: webhook,
        timestamp: Math.floor(Date.now() / 1000) - (options.age || 0),
    })
    const req = new Request("https://app.policywallet.gr/api/v1/billing/intelligence/webhook", {
        method: "POST",
        headers: options.unsigned ? {} : { "stripe-signature": signature },
        body: options.alter ? payload + " " : payload,
    })
    return (POST as unknown as (request: Request) => Promise<Response>)(req)
}
beforeEach(() => {
    vi.resetAllMocks()
    setup.config.mockReturnValue(config)
    setup.once.mockImplementation(async (_args, run) => {
        await run()
        return "processed"
    })
})
describe("signed Stripe endpoint", () => {
    it("validates the raw body and delegates event deduplication to the durable claim", async () => {
        expect((await deliver(invoice)).status).toBe(200)
        expect(setup.once).toHaveBeenCalledWith(
            { provider: "stripe-intelligence", eventId: invoice.id, sourceRoute: "/api/v1/billing/intelligence/webhook" },
            expect.any(Function),
        )
        expect(setup.sync).toHaveBeenCalledWith(config, invoice)
        setup.once.mockResolvedValueOnce("duplicate")
        expect((await deliver(invoice)).status).toBe(200)
        expect(setup.sync).toHaveBeenCalledTimes(1)
    })
    it("refuses unsigned, modified, expired or cross-mode messages before writing", async () => {
        for (const options of [{ alter: true }, { unsigned: true }, { age: 500 }])
            expect((await deliver(invoice, options)).status).toBe(400)
        expect((await deliver({ ...invoice, livemode: true })).status).toBe(400)
        expect(setup.once).not.toHaveBeenCalled()
        expect(setup.sync).not.toHaveBeenCalled()
    })
    it("requests redelivery on sync failure and ignores unrelated events", async () => {
        setup.sync.mockRejectedValueOnce(new Error("temporary failure"))
        expect((await deliver(invoice)).status).toBe(503)
        expect((await deliver({ ...invoice, type: "customer.created" })).status).toBe(200)
        expect(setup.sync).toHaveBeenCalledTimes(1)
    })
})
