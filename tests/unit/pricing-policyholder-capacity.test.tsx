import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PricingCard } from "@/components/pricing/PricingCard"
import { FeatureComparison } from "@/components/pricing/FeatureComparison"
import { buildSyntheticCatalog } from "@/lib/pricing/plan-catalog"
import { buildPublicPricingContent } from "@/lib/pricing/pricing-view-model"
import { OVERLAP_MINIMUM, OVERLAP_SCOPE } from "@/lib/pricing/public-pricing-content"
import { BASIC_REMINDER_LABEL, LADDER_LABEL } from "@/lib/renewals/reminder-copy"

describe.each(["en", "el"] as const)("Individual pricing in %s", language => {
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
        expect(cell).toBe(compare ? (language === "en" ? "Yes" : "Ναι") : OVERLAP_MINIMUM[language])
    })
})
