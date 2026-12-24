import { beforeEach, describe, expect, it, vi } from "vitest"

const { form, send, stripe } = vi.hoisted(() => ({
    form: { create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
    send: vi.fn(),
    stripe: { mode: "live", available: true },
}))
vi.mock("@/lib/db", () => ({ db: { formSubmission: form } }))
vi.mock("@/lib/email/form-emails", () => ({ sendPlanOpening: send }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/pricing/stripe-mode", () => ({
    configuredStripeMode: () => stripe.mode,
    publicCheckoutAvailability: () => ({ available: stripe.available, reason: null }),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

import { announcePlanOpening } from "@/lib/billing/plan-opening"
import { POST } from "@/app/api/v1/plan-opening/route"

const post = (body: unknown) => POST(new Request("http://localhost/api/v1/plan-opening", {
    method: "POST", headers: { "x-forwarded-for": "203.0.113.7", "user-agent": "x" }, body: JSON.stringify(body),
}))
const row = { id: "s1", email: "a@example.gr", locale: "el", source: "ph-plus:annual" }

beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(stripe, { mode: "live", available: true })
    form.updateMany.mockResolvedValue({ count: 1 })
    form.findMany.mockResolvedValue([row])
    form.delete.mockResolvedValue({})
    send.mockResolvedValue({ success: true, messageId: "m" })
})

describe("asking to be told", () => {
    it("stores the address, the plan and nothing about the device", async () => {
        form.updateMany.mockResolvedValue({ count: 0 })
        expect((await post({ email: "A@Example.gr", plan: "ph-plus", billing: "annual" })).status).toBe(200)
        expect(form.create).toHaveBeenCalledWith({ data: {
            formType: "plan_opening", email: "a@example.gr", locale: "el", source: "ph-plus:annual",
        } })
    })

    it("keeps one row per address", async () => {
        await post({ email: "a@example.gr", plan: "ph-pro" })
        expect(form.create).not.toHaveBeenCalled()
    })

    it("refuses a free or unknown plan and a broken address", async () => {
        for (const body of [{ email: "a@example.gr", plan: "ph-free" }, { email: "a@example.gr", plan: "x" }, { email: "a", plan: "ph-plus" }, null]) {
            expect((await post(body)).status).toBe(400)
        }
        expect(form.updateMany).not.toHaveBeenCalled()
    })

    it("stores nothing for a bot", async () => {
        expect((await post({ email: "a@example.gr", plan: "ph-plus", company: "x" })).status).toBe(200)
        expect(form.updateMany).not.toHaveBeenCalled()
    })
})

describe("writing when it opens", () => {
    it.each([["test", true], ["live", false]])("is silent with a %s key and availability %s", async (mode, available) => {
        Object.assign(stripe, { mode, available })
        expect(await announcePlanOpening()).toEqual({ sent: 0, failed: 0 })
        expect(form.findMany).not.toHaveBeenCalled()
    })

    it("sends once, then deletes the address", async () => {
        expect(await announcePlanOpening()).toEqual({ sent: 1, failed: 0 })
        expect(send).toHaveBeenCalledWith({ to: "a@example.gr", language: "el", plan: "ph-plus" })
        expect(form.delete).toHaveBeenCalledWith({ where: { id: "s1" } })
    })

    it("leaves a row another run has claimed", async () => {
        form.updateMany.mockResolvedValue({ count: 0 })
        await announcePlanOpening()
        expect(send).not.toHaveBeenCalled()
    })

    it.each([{ success: false, error: "down" }, { success: true, messageId: "dev-outbound-blocked" }])("keeps the address when nothing left (%o)", async (result) => {
        send.mockResolvedValue(result)
        expect(await announcePlanOpening()).toEqual({ sent: 0, failed: 1 })
        expect(form.delete).not.toHaveBeenCalled()
        expect(form.updateMany).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: { emailSent: false } })
    })
})
