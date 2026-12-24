import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { submitWithdrawal } from "@/app/(protected)/account/withdrawal"

const m = vi.hoisted(() => ({
    auth: vi.fn(), subscription: vi.fn(), create: vi.fn(), find: vi.fn(), update: vi.fn(), send: vi.fn(),
}))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: m.auth }))
vi.mock("@/lib/email/email-service", () => ({ sendEmail: m.send }))
vi.mock("@/lib/db", () => ({
    db: { subscription: { findFirst: m.subscription }, activityLog: { create: m.create, findFirst: m.find, update: m.update } },
    isUniqueConstraintViolation: (e: Error) => e.message === "duplicate",
}))

const input = { id: "local-contract", email: "holder@example.org", language: "en", name: "Alex Demo", confirmed: true }
const user = { id: "holder", email: input.email, emailVerified: new Date() }

beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T15:05:09Z") })
    m.auth.mockResolvedValue({ dbUser: user })
    m.subscription.mockResolvedValue({ id: input.id, createdAt: new Date("2026-10-10"), plan: { displayName: "Family" } })
    m.send.mockResolvedValue({ success: true })
    m.update.mockResolvedValue({})
})

afterEach(() => void vi.useRealTimers())

describe("web subscription withdrawal", () => {
    it.each(["el", "en"])("delivers the exact timestamped declaration in %s", async language => {
        const result = await submitWithdrawal({ ...input, language })
        if (result.status !== "sent") throw Error(result.status)
        expect(m.subscription).toHaveBeenCalledWith(expect.objectContaining({ where: {
            id: input.id, userId: user.id, provider: "stripe", stripeSubscriptionId: { not: null }, plan: { planType: "policyholder" },
        } }))
        for (const field of [input.name, input.id, input.email, "Family", language === "el" ? "24 Δεκεμβρίου 2026" : "24 December 2026", "17:05:09"]) {
            expect(result.receipt).toContain(field)
        }
        expect(m.send).toHaveBeenCalledTimes(2)
        for (const to of ["info@policywallet.gr", user.email]) {
            expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ to, text: result.receipt }))
        }
        expect(JSON.stringify(m.create.mock.calls)).not.toContain(input.name)
        expect(JSON.stringify(m.create.mock.calls)).not.toContain(input.email)
    })

    it("does not deliver to another address or process an unconfirmed or unrelated contract", async () => {
        for (const override of [{ confirmed: false }, { name: "  " }, { name: "<script>" }, { email: "other@example.org" }]) {
            expect(await submitWithdrawal({ ...input, ...override })).toEqual({ status: "failed" })
        }
        m.subscription.mockResolvedValueOnce(null)
        expect(await submitWithdrawal(input)).toEqual({ status: "failed" })
        expect(m.create).not.toHaveBeenCalled()
        expect(m.send).not.toHaveBeenCalled()
    })

    it("replays the original receipt without duplicate messages", async () => {
        const receipt = await submitWithdrawal(input)
        const original = m.create.mock.calls[0][0].data
        m.create.mockRejectedValueOnce(new Error("duplicate"))
        m.find.mockResolvedValueOnce({ timestamp: original.timestamp, metadata: { ...original.metadata, status: "sent" } })
        expect(await submitWithdrawal(input)).toEqual(receipt)
        expect(m.send).toHaveBeenCalledTimes(2)
    })

    it("gives a downloadable receipt if the email service fails", async () => {
        m.send.mockRejectedValue(new Error("transport"))
        expect(await submitWithdrawal(input)).toMatchObject({ status: "pending", receipt: expect.stringContaining(input.id) })
    })

    it("does not send customer details to an unverified mailbox", async () => {
        m.auth.mockResolvedValue({ dbUser: { ...user, emailVerified: null } })
        expect(await submitWithdrawal(input)).toMatchObject({ status: "recorded" })
        expect(m.send).toHaveBeenCalledTimes(1)
        expect(m.send.mock.calls[0][0].to).toBe("info@policywallet.gr")
    })
})
