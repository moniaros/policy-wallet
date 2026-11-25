/**
 * A 404 inside the signed-in app leads back into the account, not to the
 * public homepage (journeys audit 2026-11-25, B8). The root app/not-found.tsx
 * still serves unknown public URLs.
 */
import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }), usePathname: () => "/wallet/x" }))

import ProtectedNotFound from "@/app/(protected)/not-found"

describe("the signed-in 404", () => {
    it("keeps the person in their account: one door to their home, one back", () => {
        render(<LanguageProvider><TranslationsProvider><ProtectedNotFound /></TranslationsProvider></LanguageProvider>)
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Δεν βρέθηκε")
        const links = screen.getAllByRole("link")
        expect(links.map((a) => a.getAttribute("href"))).toEqual(["/dashboard"])
        expect(screen.getByRole("button", { name: "Πίσω" })).toBeTruthy()
        // Never the public homepage.
        expect(document.querySelector('a[href="/"]')).toBeNull()
    })
})
