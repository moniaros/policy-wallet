import { render, fireEvent } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { PricingComparison } from "@/components/account/PricingComparison"
import { PlanFactsProvider } from "@/components/monetization/PlanFactsProvider"
import { PricingCard } from "@/components/pricing/PricingCard"
import { FeatureComparison } from "@/components/pricing/FeatureComparison"
import { buildSyntheticCatalog } from "@/lib/pricing/plan-catalog"
import { buildPublicPricingContent } from "@/lib/pricing/pricing-view-model"
import { carriedPlanAdditions, OVERLAP_MINIMUM, OVERLAP_SCOPE } from "@/lib/pricing/public-pricing-content"
import { BASIC_REMINDER_LABEL, LADDER_LABEL } from "@/lib/renewals/reminder-copy"

const locale = vi.hoisted(() => ({ language: "en" }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => locale }))
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: vi.fn() }))

describe.each(["en", "el"] as const)("Individual pricing in %s", language => {
    it("answers a full wallet with the cheapest fitting upgrade for the selected period", () => {
        locale.language = language
        const checkout = { available: false, reason: "sandbox_in_production" } as const
        const catalog = structuredClone(buildSyntheticCatalog())
        const { policyholder } = buildPublicPricingContent(catalog, checkout)
        const facts = { policyholder, checkout, freePolicyLimit: 1, plusPolicyLimit: 10, tiers: {
            plus: { planId: "ph-plus", monthlyEur: 4, annualEur: 48, trialDays: 0 },
            pro: { planId: "ph-pro", monthlyEur: 5, annualEur: 45, trialDays: 0 },
        } }
        const comparison = (used: number) => (
            <PlanFactsProvider facts={facts}>
                <PricingComparison currentPlanId="ph-free" fullWalletSize={used} onSelectPlan={vi.fn()} />
            </PlanFactsProvider>
        )
        const { container, rerender, getAllByRole } = render(comparison(1))
        const target = () => container.querySelector('[role=status] a')?.getAttribute("href")
        expect(target()).toBe("#plan-ph-plus")
        expect(container.textContent).not.toMatch(/Recommended|Προτείνεται/)
        fireEvent.click(getAllByRole("radio")[1])
        expect(target()).toBe("#plan-ph-pro")
        fireEvent.click(getAllByRole("radio")[0])
        rerender(comparison(10))
        expect(target()).toBe("#plan-ph-pro")
        rerender(comparison(25))
        expect(target()).toBeUndefined()
    })

    it("keeps Free visible on annual billing and avoids promising disabled checkout", () => {
        locale.language = language
        const checkout = { available: false, reason: "sandbox_in_production" } as const
        const catalog = structuredClone(buildSyntheticCatalog())
        Object.assign(catalog.find(p => p.id === "ph-pro")!.entitlements, { policies: 18 })
        const { policyholder } = buildPublicPricingContent(catalog, checkout)
        const { container, getAllByRole } = render(
            <PlanFactsProvider facts={{ policyholder, tiers: {}, checkout, freePolicyLimit: 1, plusPolicyLimit: 10 }}>
                <PricingComparison currentPlanId="ph-free" onSelectPlan={vi.fn()} />
            </PlanFactsProvider>
        )
        fireEvent.click(getAllByRole("radio")[1])
        const [free, plus, family] = getAllByRole("article")
        expect(free.textContent).toMatch(/€0|0\s*€/u)
        expect(free.textContent).toContain(BASIC_REMINDER_LABEL[language])
        expect(free.textContent).not.toContain(OVERLAP_SCOPE[language])
        expect(plus.textContent).toContain(OVERLAP_SCOPE[language])
        expect(family.textContent).toContain("18")
        expect(container.textContent).not.toMatch(/οποτεδήποτε|at any time|payment methods|μέθοδοι πληρωμής/i)
        expect(container.querySelectorAll("[data-checkout-unavailable]")).toHaveLength(2)
    })

    it("lists only usable additions and keeps the FAQ honest while purchases are paused", () => {
        const catalog = structuredClone(buildSyntheticCatalog())
        Object.assign(catalog.find(p => p.id === "ph-plus")!.entitlements, { policies: 8 })
        const { plans, faqItems } = buildPublicPricingContent(catalog,
            { available: false, reason: "sandbox_in_production" }).policyholder
        const upgrade = faqItems.find(item => item.checkoutQuestion)!
        expect(upgrade.answer[language]).toMatch(/paused|κλειστές/)
        const plus = carriedPlanAdditions("ph-plus", language, plans)
        expect(plus.join(" ")).toContain(OVERLAP_SCOPE[language])
        expect(plus.join(" ")).toContain("8")
        expect(plus).toContain(LADDER_LABEL[language])
        const fromPlus = carriedPlanAdditions("ph-pro", language, plans, "plus")
        expect(fromPlus.join(" ")).not.toContain(OVERLAP_SCOPE[language])
        expect(fromPlus).not.toContain(LADDER_LABEL[language])
    })

    it.each([
        { id: "ph-free", limit: 1, full: true, compare: false },
        { id: "ph-free", limit: 2, full: false, compare: true },
        { id: "ph-plus", limit: 1, full: false, compare: false },
        { id: "ph-plus", limit: null, full: true, compare: true },
    ])("reflects the current capacity and schedule for $id ($limit)", ({ id, limit, full, compare }) => {
        const catalog = structuredClone(buildSyntheticCatalog())
        Object.assign(catalog.find(p => p.id === id)!.entitlements, { policies: limit, notifications: full })
        const { plans, comparisonRows } = buildPublicPricingContent(catalog).policyholder
        const plan = plans.find(p => (p.checkoutPlanId ?? "ph-free") === id)!
        const row = comparisonRows.find(r => r.claim === "duplicateDetection")!
        const card = render(<PricingCard plan={plan} language={language} billingPeriod="monthly"
            actionLabel={plan.name} onSelectPlan={() => {}} />)
        const text = card.container.textContent!
        expect(text.includes(row.name[language])).toBe(compare)
        expect(text.includes(OVERLAP_SCOPE[language])).toBe(compare)
        expect(text.includes(LADDER_LABEL[language])).toBe(full)
        expect(text.includes(BASIC_REMINDER_LABEL[language])).toBe(!full)
        const table = render(<FeatureComparison language={language} plans={[plan]} rows={[row]} />)
        const cell = table.getByRole("cell").textContent
        // The phone layout repeats the plan name above each value.
        expect(cell).toBe(plan.name[language] + (compare ? (language === "en" ? "Yes" : "Ναι") : OVERLAP_MINIMUM[language]))
    })
})
