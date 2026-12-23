// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/wallet/add" }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "el", t: getTranslations("el") }) }))
vi.mock("@/app/(protected)/wallet/actions", () => ({ createPolicy: vi.fn() }))
vi.mock("@/components/monetization/UpgradeModal", () => ({ UpgradeModal: () => null }))

import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"

describe("declining AI reading", () => {
    beforeAll(() => { Element.prototype.scrollIntoView = vi.fn() })

    it("offers a way to add the policy without AI", () => {
        const { container } = render(<AddPolicyClient {...({ insurers: [], types: [], hasAiConsent: false, deepAnalysisAvailable: false, deepAnalysisPlan: "Family", initialExtraction: "available" } as any)} />)
        const file = new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" })
        fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } })
        fireEvent.submit(container.querySelector("form")!)
        expect(screen.queryByText(getTranslations("el").common.aiConsentDeclined)).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Όχι τώρα" }))
        const notice = screen.getByText(getTranslations("el").common.aiConsentDeclined).parentElement!
        expect(notice.querySelector("a")!.getAttribute("href")).toBe("/wallet/add?method=manual")
    })
})
