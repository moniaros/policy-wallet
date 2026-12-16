import { describe, expect, it, vi } from "vitest"
import { loadPlanManagement } from "@/app/(public)/pricing/admin-panel"
import { act, fireEvent, render, screen } from "@testing-library/react"
import PricingPage from "@/app/(public)/pricing/PricingPageClient"

const auth = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: auth }))
vi.mock("@/app/(protected)/admin/plans/PlanTable", () => ({ PlanTable: () => null }))

describe("plan management on public pricing", () => {
    it.each([null, "policyholder", "agent", "nonadmin"])("withholds the admin table for %s", async roles => {
        auth.mockResolvedValue(roles ? { dbUser: { roles }, supabaseUser: { id: "visitor" } } : null)
        expect(await loadPlanManagement()).toBeNull()
    })
    it("checks the database role and scopes the panel to the current session", async () => {
        auth.mockResolvedValue({ dbUser: { roles: "agent, admin" }, supabaseUser: { id: "staff" } })
        const result = await loadPlanManagement()
        expect(result?.userId).toBe("staff")
        expect(result?.table).toBeTruthy()
    })
})


let signOut: () => void
vi.mock("@/lib/supabase/client", () => ({
    createClient: () => ({ auth: {
        getSession: async () => ({ data: { session: { user: { id: "staff" } } } }),
        onAuthStateChange: (listener: (event: string, session: null) => void) => {
            signOut = () => listener("SIGNED_OUT", null)
            return { data: { subscription: { unsubscribe: vi.fn() } } }
        },
    } }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en" }) }))
vi.mock("@/components/public/PublicHeader", () => ({ PublicHeader: () => null }))
vi.mock("@/components/landing/PublicMegaFooter", () => ({ PublicMegaFooter: () => null }))
vi.mock("@/components/landing/PartnerPerksSection", () => ({ PartnerPerksSection: () => null }))

it("routes each audience to the protected editor and removes controls on sign-out", async () => {
    auth.mockResolvedValue({ dbUser: { roles: "admin" }, supabaseUser: { id: "staff" } })
    render(<PricingPage />)
    expect(await screen.findByText("Manage plans")).toBeTruthy()
    expect(screen.getByText("Edit · Free").getAttribute("href")).toBe("/admin/plans/ph-free")
    fireEvent.click(screen.getByRole("button", { name: "Agents & agencies" }))
    expect(screen.getByText("Edit · Agent Pro").getAttribute("href")).toBe("/admin/plans/agent-pro")
    fireEvent.click(screen.getByRole("button", { name: "Yearly billing" }))
    expect(screen.getByText("€790")).toBeTruthy()
    act(() => signOut())
    expect(screen.queryByText("Manage plans")).toBeNull()
    expect(screen.queryByText("Edit · Agent Pro")).toBeNull()
})
