import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PlanRecommender } from "@/src/design-system/plan-recommender"
import { publicPricingContent } from "@/lib/pricing/public-pricing-content"

// The live plan rows decide the limits; the code defaults are only a fallback.
const LIVE: Record<string, number> = { free: 1, plus: 3, pro: 10 }
const plans = publicPricingContent.policyholder.plans.map((plan) => ({ ...plan, policyLimit: LIVE[plan.key] }))

describe("plan recommender", () => {
    it("recommends by the live limits the cards show", () => {
        const { container } = render(<PlanRecommender locale="el" plans={plans} />)
        const slider = screen.getByRole("slider")
        const verdict = () => container.querySelector("[aria-live]")?.textContent
        fireEvent.change(slider, { target: { value: "3" } })
        expect(verdict()).toContain("Plus — χωράει έως 3 ")
        fireEvent.change(slider, { target: { value: "4" } })
        expect(verdict()).toContain("Family — χωράει έως 10 ")
        fireEvent.change(slider, { target: { value: "11" } })
        expect(verdict()).toContain("Πάνω από 10 ασφαλιστήρια")
    })

    it("renders nothing when no plan states a limit", () => {
        const { container } = render(<PlanRecommender locale="el" plans={plans.map((p) => ({ ...p, policyLimit: undefined }))} />)
        expect(container.innerHTML).toBe("")
    })
})

const PAID_DEFAULT = /DEFAULT_ENTITLEMENT_LIMITS(?:\[[^\]]+\]|\.(?:plus|pro))\.policies|\d+ (?:ασφαλιστήρια|policies) \((?:Plus|Family)\)/
// The fallback catalogue itself, used only when the plan rows cannot be read.
// feature-gates names the same defaults for PlanFactsProvider, which prefers the live facts.
const FALLBACK = new Set(["lib/pricing/public-pricing-content.ts", "lib/monetization/feature-gates.ts"])

describe("paid policy limits are never printed from the code defaults", () => {
    it("holds in every tracked source file", () => {
        const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx"], { encoding: "utf8" })
            .split("\n")
            .filter((f) => f && !f.startsWith("tests/") && !FALLBACK.has(f))
        expect(files.length).toBeGreaterThan(500)
        expect(files.filter((f) => PAID_DEFAULT.test(readFileSync(f, "utf8")))).toEqual([])
    })

    it("catches the probe", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/paid-limit-default.tsx.txt", "utf8").trim().split("\n")
        expect(probe.every((line) => PAID_DEFAULT.test(line))).toBe(true)
    })
})
