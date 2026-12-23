import { render, screen } from "@testing-library/react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("@/app/(protected)/account/actions", () => ({ createBillingPortalSession: vi.fn() }))

import { AgentPlanSection } from "@/components/settings/sections/AgentPlanSection"
import type { AgentPlanData } from "@/app/(protected)/account/data"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"

const plan: AgentPlanData = {
    tier: "agent_pro", isPaid: true, renewal: { date: "2027-10-19T09:00:00Z", autoRenew: true }, paymentFailed: false,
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
        const ends = show({ ...plan, renewal: { ...plan.renewal!, autoRenew: false } }).container.textContent
        expect(ends).not.toBe(renews)
    })

    it("does not promise a renewal on a day already gone", () => {
        const { container } = show({ ...plan, renewal: { date: "2026-03-17T09:00:00Z", autoRenew: true } })
        expect(container.textContent).toContain("Η τελευταία καταχωρισμένη ημερομηνία χρέωσης ήταν")
        expect(container.textContent).not.toContain("Ανανεώνεται στις")
    })

    it("words a missing limit instead of showing a symbol", () => {
        const { container } = show({ ...plan, tier: "agency", maxCustomers: null, analysesPerMonth: null })
        expect(container.textContent).toContain("Χωρίς όριο")
        expect(container.textContent).not.toContain("∞")
    })
})
