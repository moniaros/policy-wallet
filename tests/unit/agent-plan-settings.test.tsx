import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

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

    it("words a missing limit instead of showing a symbol", () => {
        const { container } = show({ ...plan, tier: "agency", maxCustomers: null, analysesPerMonth: null })
        expect(container.textContent).toContain("Χωρίς όριο")
        expect(container.textContent).not.toContain("∞")
    })
})
