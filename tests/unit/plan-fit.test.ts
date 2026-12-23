import { describe, it, expect, vi } from "vitest"
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock("@/lib/db", () => ({ db: {} }))

import { buildSyntheticCatalog } from "@/lib/pricing/plan-catalog"
import { buildPublicPricingContent } from "@/lib/pricing/pricing-view-model"
import { findPlan, yearDifference, type Need } from "@/lib/pricing/plan-fit"

const view = () => buildPublicPricingContent(structuredClone(buildSyntheticCatalog()), {
    available: false, reason: "sandbox_in_production",
})

describe("Choosing a plan by capacity and enforced capabilities", () => {
    it.each<[Need, string | undefined]>([
        [{ audience: "policyholder", count: 1, goal: "organize" }, "free"],
        [{ audience: "policyholder", count: 2, goal: "organize" }, "plus"],
        [{ audience: "policyholder", count: 5, goal: "analysis" }, "pro"],
        [{ audience: "policyholder", count: 1, goal: "household" }, "pro"],
        [{ audience: "policyholder", count: 10, goal: "organize" }, "pro"],
        [{ audience: "policyholder", count: 11, goal: "organize" }, undefined],
        [{ audience: "policyholder", count: 0, goal: "organize" }, undefined],
        [{ audience: "agent", count: 10, seats: 1, goal: "organize" }, "agent-free"],
        [{ audience: "agent", count: 11, seats: 1, goal: "organize" }, "agent-starter"],
        [{ audience: "agent", count: 8, seats: 1, goal: "automation" }, "agent-pro"],
        [{ audience: "agent", count: 8, seats: 1, goal: "commissions" }, "agent-pro"],
        [{ audience: "agent", count: 40, seats: 2, goal: "organize" }, "agent-pro"],
        [{ audience: "agent", count: 40, seats: 0, goal: "organize" }, undefined],
        [{ audience: "agent", count: 40, seats: 9, goal: "organize" }, undefined],
    ])("matches %j to %s for both periods", (need, key) => {
        for (const period of ["annual", "monthly"] as const) {
            const result = findPlan(view()[need.audience].plans.reverse(), need, period)
            expect(result?.plan.key).toBe(key)
            if (result?.rate) expect(result.plan.checkoutUnavailableReason).toBe("sandbox_in_production")
        }
    })
    it("uses admin-edited limits, visibility, prices and annual direction", () => {
        const catalog = structuredClone(buildSyntheticCatalog())
        const plus = catalog.find(p => p.id === "ph-plus")!
        Object.assign(plus, { monthlyEur: 20, effectiveAnnualEur: 49 })
        const need = { audience: "policyholder", goal: "organize", count: 3 } as const
        const plan = () => buildPublicPricingContent(catalog, { available: true, reason: null }).policyholder.plans
        expect(findPlan(plan(), need, "monthly")?.plan.key).toBe("pro")
        expect(findPlan(plan(), need, "annual")?.plan.key).toBe("plus")
        Object.assign(plus.entitlements, { policies: 2 })
        expect(findPlan(plan(), need, "annual")?.plan.key).toBe("pro")
        catalog.find(p => p.id === "ph-pro")!.isPublic = false
        expect(findPlan(plan(), need, "annual")).toBeNull()
        const p = plan().find(p => p.key === "plus")!
        expect(yearDifference(p)).toEqual(191)
        p.pricing.monthly.value = 2.99
        expect(yearDifference(p)).toEqual(-13.12)
    })
})
