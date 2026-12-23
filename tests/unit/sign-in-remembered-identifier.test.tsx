import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { el } from "@/lib/i18n/translations/el"

/**
 * A returning visitor finds what they signed in with, in its own field.
 *
 * The page used to strip everything but digits and call the rest a phone
 * number, so «maria85@…» came back in the phone field, where no passkey is offered.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "el", setLanguage: vi.fn(), t: el }) }))
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }))
vi.mock("@/components/auth/AuthShell", () => ({ AuthShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock("@/components/auth/TrustPanel", () => ({ TrustPanel: () => null }))
vi.mock("@/components/auth/SocialAuthRow", () => ({ SocialAuthRow: () => null }))
vi.mock("@/lib/auth/social-providers", () => ({ liveProvidersFor: () => [] }))

import SignInPage from "@/app/auth/signin/page"

describe("the sign-in page remembers who signed in here", () => {
    beforeEach(() => window.localStorage.clear())

    it.each(["maria@example.gr", "maria85@example.gr", "maria+1@example.gr", "6912345678@example.gr"])("%s goes to the email field", async (saved) => {
        window.localStorage.setItem("pw_quick_identifier", saved)
        const { container } = render(<SignInPage />)
        expect(await screen.findByDisplayValue(saved)).toBe(container.querySelector("#signin-email"))
    })

    it.each(["6912345678", "+30 691 234 5678"])("%s goes to the phone field", async (saved) => {
        window.localStorage.setItem("pw_quick_identifier", saved)
        const { container } = render(<SignInPage />)
        expect(await screen.findByDisplayValue(saved)).toBe(container.querySelector("#signin-phone"))
    })
})
