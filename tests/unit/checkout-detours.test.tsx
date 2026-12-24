/** What a customer is told on the turns around a purchase: leaving it, changing plan, withdrawing. */
import { render, screen, waitFor, fireEvent } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ findFirst: vi.fn(), message: vi.fn(), submit: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { subscription: { findFirst: m.findFirst } } }))
vi.mock("sonner", () => ({ toast: { message: m.message } }))
vi.mock("next/navigation", () => ({ usePathname: () => "/upgrade" }))
vi.mock("@/app/(protected)/account/withdrawal", () => ({ submitWithdrawal: m.submit }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { getTranslations } = await import("@/lib/i18n")
    const value = { language: "en", t: getTranslations("en") }
    return { useLanguage: () => value }
})

import { CheckoutLeftNotice } from "@/components/monetization/CheckoutLeftNotice"
import { PlanSwitchNotice } from "@/components/monetization/PlanSwitchNotice"
import { WithdrawalForm } from "@/components/settings/sections/WithdrawalForm"
import { planBeingReplaced } from "@/lib/billing/plan-switch"

beforeEach(() => vi.clearAllMocks())

describe("leaving the payment page", () => {
    it("says nothing was charged, once, and keeps the rest of the address", async () => {
        window.history.replaceState(null, "", "/upgrade?reason=policy_limit&checkout=cancelled#plan-ph-plus")
        render(<CheckoutLeftNotice />)
        await waitFor(() => expect(m.message).toHaveBeenCalledOnce())
        expect(m.message.mock.calls[0][0]).toContain("Nothing was charged")
        expect(window.location.pathname + window.location.search + window.location.hash).toBe("/upgrade?reason=policy_limit#plan-ph-plus")
    })

    it.each(["/upgrade", "/upgrade?checkout=success"])("is silent on %s", async (path) => {
        window.history.replaceState(null, "", path)
        render(<CheckoutLeftNotice />)
        await new Promise((done) => setTimeout(done, 20))
        expect(m.message).not.toHaveBeenCalled()
    })
})

describe("changing plan", () => {
    it.each([["active", /credit/, /trial/], ["trialing", /trial/, /credit/]])("explains what happens to a plan that is %s", async (stripeStatus, says, not) => {
        m.findFirst.mockResolvedValue({ stripeStatus, plan: { displayName: "Plus" } })
        render(<PlanSwitchNotice current={await planBeingReplaced("u1", "policyholder")} language="en" />)
        const text = screen.getByRole("status").textContent
        expect(text).toContain("Plus")
        expect(text).toMatch(says)
        expect(text).not.toMatch(not)
    })

    it("says nothing to somebody on the free plan", async () => {
        m.findFirst.mockResolvedValue(null)
        const { container } = render(<PlanSwitchNotice current={await planBeingReplaced("u1", "agent")} language="el" />)
        expect(container).toBeEmptyDOMElement()
    })
})

describe("withdrawing", () => {
    it.each([true, false])("mentions renewal only while it is on (%s)", async (renewing) => {
        m.submit.mockResolvedValue({ status: "sent", receipt: "receipt" })
        render(<WithdrawalForm language="en" initiallyOpen renewing={renewing}
            details={{ name: "Alex", email: "a@example.org", contracts: [{ id: "c1", plan: "Plus", started: "2026-12-24T10:00:00Z" }] }} />)
        fireEvent.click(screen.getByRole("button", { name: "Review declaration" }))
        fireEvent.click(screen.getByRole("button", { name: "Confirm withdrawal" }))
        await screen.findByText("receipt")
        expect(screen.queryAllByRole("link", { name: "Stop automatic renewal" })).toHaveLength(renewing ? 1 : 0)
    })
})
