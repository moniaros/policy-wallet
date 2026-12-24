import { fireEvent, render, screen } from "@testing-library/react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("@/app/(protected)/account/actions", () => ({ createBillingPortalSession: vi.fn(), cancelSubscription: vi.fn(), resumeSubscription: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { AgentPlanSection } from "@/components/settings/sections/AgentPlanSection"
import type { AgentPlanData } from "@/app/(protected)/account/data"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"

const subscription = {
    id: "s1", status: "active", currentPeriodEnd: "2027-10-19T09:00:00Z", autoRenew: true, provider: "stripe",
    rate: { amountEur: 790, period: "annual" as const }, resumable: true,
}
const plan: AgentPlanData = {
    tier: "agent_pro", isPaid: true, subscription, paymentFailed: false,
    customers: 5, maxCustomers: 500, analysesPerMonth: 150, hasBillingAccount: false, hasPersonalPlan: false,
}
const show = (data: AgentPlanData) => render(<LanguageProvider initialLanguage="el"><TranslationsProvider><AgentPlanSection data={data} /></TranslationsProvider></LanguageProvider>)

// Pinned: the fixture renews in the future, and this file must not expire with it.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") }) })
afterAll(() => { vi.useRealTimers() })

describe("an agent's subscription page is about the agent plan", () => {
    it("names the plan, its limits and where to compare", () => {
        const { container } = show(plan)
        expect(screen.getByText("Pro")).toBeInTheDocument()
        expect(container.textContent).toContain("500")
        expect(container.textContent).toContain("150")
        expect(container.querySelector('a[href="/agent/pricing"]')).not.toBeNull()
        expect(container.textContent).not.toContain("πορτοφόλι")
    })

    it("does not say a cancelled plan renews", () => {
        const renews = show(plan).container.textContent
        const ends = show({ ...plan, subscription: { ...subscription, autoRenew: false } }).container.textContent
        expect(ends).not.toBe(renews)
    })

    it("shows what is paid and lets an advisor stop or restart renewal without the payment portal", () => {
        const running = show(plan)
        expect(running.container.textContent).toMatch(/790\s€ τον χρόνο/)
        expect(running.getByRole("button", { name: "Διακοπή αυτόματης ανανέωσης" })).toBeInTheDocument()
        running.unmount()
        show({ ...plan, subscription: { ...subscription, autoRenew: false } })
        expect(screen.getByRole("button", { name: "Ενεργοποίηση ανανέωσης" })).toBeInTheDocument()
    })

    it("does not tell an advisor they have a consumer's right to withdraw", () => {
        show(plan)
        fireEvent.click(screen.getByRole("button", { name: "Διακοπή αυτόματης ανανέωσης" }))
        const dialog = screen.getByRole("button", { name: "Διατήρηση ανανέωσης" }).closest("[role=dialog],[role=alertdialog]")!
        expect(dialog.textContent).toContain("Διατηρείτε την πρόσβαση")
        expect(dialog.textContent).not.toContain("υπαναχώρησης")
    })

    it("offers no switch for a plan bought in an app store", () => {
        show({ ...plan, subscription: { ...subscription, provider: "revenue_cat", resumable: false } })
        expect(screen.queryByRole("button", { name: "Διακοπή αυτόματης ανανέωσης" })).toBeNull()
    })

    it("does not promise a renewal on a day already gone", () => {
        const { container } = show({ ...plan, subscription: { ...subscription, currentPeriodEnd: "2026-03-17T09:00:00Z" } })
        expect(container.textContent).toContain("Η τελευταία καταχωρισμένη ημερομηνία χρέωσης ήταν")
        expect(container.textContent).not.toContain("Ανανεώνεται στις")
    })

    it("words a missing limit instead of showing a symbol", () => {
        const { container } = show({ ...plan, tier: "agency", maxCustomers: null, analysesPerMonth: null })
        expect(container.textContent).toContain("Χωρίς όριο")
        expect(container.textContent).not.toContain("∞")
    })
})
