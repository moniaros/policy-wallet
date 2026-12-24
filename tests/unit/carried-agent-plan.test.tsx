// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"

const upgrade = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ error: "x" })))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", t: getTranslations("en") }) }))
vi.mock("@/app/(protected)/account/actions", () => ({ upgradeSubscription: upgrade }))
vi.mock("@/components/monetization/PlanFactsProvider", () => ({ usePlanFacts: () => ({ checkout: { available: true, reason: null } }) }))

import { carriedAgentPlan } from "@/lib/pricing/carried-agent-plan"
import { CarriedAgentPlanCard } from "@/components/monetization/CarriedAgentPlanCard"
import { AgentPricingClient } from "@/app/(protected)/agent/pricing/AgentPricingClient"

const prices = { "agent-starter": { monthly: 29, annual: 290 }, "agent-pro": { monthly: 79, annual: 790 }, "agent-agency": { monthly: 199, annual: 1990 } }

describe("the plan an advisor picked before signing up", () => {
    beforeEach(() => { localStorage.clear(); upgrade.mockClear() })

    it("points at the plan and the period, for known plans only", () => {
        expect(carriedAgentPlan("agent-pro", "annual")?.href).toBe("/agent/pricing?billing=annual#plan-agent-pro")
        expect(carriedAgentPlan("agent-starter")?.href).toBe("/agent/pricing#plan-agent-starter")
        for (const other of ["agent-agency", "agent-free", "ph-pro", "//evil", undefined, {}]) expect(carriedAgentPlan(other)).toBeNull()
    })

    it("stays on the dashboard until put away", () => {
        const plan = carriedAgentPlan("agent-pro")!
        const view = render(<CarriedAgentPlanCard plan={plan} />)
        expect(screen.getByRole("link").getAttribute("href")).toBe(plan.href)
        fireEvent.click(screen.getByRole("button"))
        view.unmount()
        const again = render(<CarriedAgentPlanCard plan={plan} />)
        expect(again.container.innerHTML).toBe("")
    })

    it("buys the period on screen", async () => {
        render(<AgentPricingClient currentTier="agent_free" prices={prices} initialBilling="annual" />)
        expect(document.body.textContent).toContain("€790")
        fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }))
        await waitFor(() => expect(upgrade).toHaveBeenLastCalledWith("agent-pro", "annual", "/dashboard/agent"))
        fireEvent.click(screen.getByRole("radio", { name: "Monthly" }))
        expect(document.body.textContent).toContain("€79/month")
    })
})
