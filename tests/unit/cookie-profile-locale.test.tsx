import { expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { CookieConsentBanner } from "@/components/compliance/CookieConsentBanner"
import { LanguageProvider } from "@/contexts/LanguageContext"

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
    usePathname: () => "/onboarding",
    useSearchParams: () => new URLSearchParams(),
}))

it("keeps the root cookie sheet in the signed-in layout's language", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
    const tree = (language: "en" | "el") => (
        <LanguageProvider>
            <LanguageProvider initialLanguage={language}><main /></LanguageProvider>
            <CookieConsentBanner />
        </LanguageProvider>
    )
    const { rerender } = render(tree("en"))
    expect(await screen.findByText("Necessary Only")).toBeVisible()
    rerender(tree("el"))
    expect(await screen.findByText("Μόνο απαραίτητα")).toBeVisible()
})
