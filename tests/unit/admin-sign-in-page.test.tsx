import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { el } from "@/lib/i18n/translations/el"

const { push, auth, query } = vi.hoisted(() => ({
    query: { value: "" },
    push: vi.fn(),
    auth: { signInWithPassword: vi.fn(), getUser: vi.fn(), signOut: vi.fn() },
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(query.value) }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "el", setLanguage: vi.fn(), t: el }) }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth }) }))
vi.mock("@/components/ui/LocaleToggle", () => ({ LocaleToggle: () => null }))
vi.mock("@/components/auth/DesktopOnly", () => ({ DesktopOnly: () => null }))
vi.mock("@/components/auth/SocialAuthRow", () => ({ SocialAuthRow: ({ role }: { role: string }) => <div data-role={role}>social</div> }))
vi.mock("@/lib/auth/social-providers", () => ({ liveProvidersFor: () => ["google"] }))
vi.mock("@/app/auth/actions", () => ({ recordSignIn: vi.fn(async () => {}) }))

import SignInPage from "@/app/auth/signin/page"
import { SignInFeatures } from "@/app/auth/signin/PasskeyAvailability"

const copy = el.auth.signInPage
const open = (adminOnly: boolean) => render(<SignInFeatures enabled={false} adminOnly={adminOnly}><SignInPage /></SignInFeatures>)
const signInAs = async (roles: string) => {
    const user = { app_metadata: { roles }, user_metadata: {} }
    auth.signInWithPassword.mockResolvedValue({ data: { user }, error: null })
    auth.getUser.mockResolvedValue({ data: { user } })
    const { container } = open(true)
    fireEvent.change(container.querySelector("#signin-email")!, { target: { value: "a@example.gr" } })
    fireEvent.change(container.querySelector("#signin-password")!, { target: { value: "test-password" } })
    fireEvent.submit(container.querySelector("form")!)
}

describe("the sign-in page on the admin host", () => {
    beforeEach(() => { vi.clearAllMocks(); query.value = ""; window.localStorage.clear() })

    it("is a login form only", () => {
        const { container } = open(true)
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(copy.adminTitle)
        for (const gone of [copy.createAccount, copy.phoneTab, "social", /Αρχική/]) expect(screen.queryByText(gone), String(gone)).toBeNull()
        expect(container.querySelector("aside")).toBeNull()
        expect(container.querySelector('a[href*="/auth/signup"]')).toBeNull()
    })

    it("keeps the full page everywhere else", () => {
        open(false)
        for (const kept of [copy.createAccount, copy.phoneTab, "social", /Αρχική/]) expect(screen.getByText(kept), String(kept)).toBeTruthy()
    })

    it("sends an admin to the console", async () => {
        await signInAs("policyholder,admin")
        await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/dashboard"))
        expect(auth.signOut).not.toHaveBeenCalled()
    })

    it("refuses anyone else and ends only this session", async () => {
        await signInAs("agent")
        expect((await screen.findByRole("alert")).textContent).toContain(copy.adminOnly)
        expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" })
        expect(push).not.toHaveBeenCalled()
    })
})

describe("the sign-in page for agents (agent.policywallet.gr)", () => {
    it.each([["as=agent", "agent", "/auth/signup/agent"], ["", "policyholder", "/auth/signup"]])("«%s» signs up as %s", (value, role, href) => {
        query.value = value
        open(false)
        expect(screen.getByText("social").dataset.role).toBe(role)
        expect(screen.getByText(copy.createAccount).getAttribute("href")).toBe(href)
    })
})
