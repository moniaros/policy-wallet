import { render, fireEvent, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"

const { createPolicy, push } = vi.hoisted(() => ({
    createPolicy: vi.fn(async (_data: FormData) => ({ success: true, policyId: "manual" })),
    push: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("@/app/(protected)/wallet/actions", () => ({ createPolicy }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { en } = await import("@/lib/i18n/translations/en")
    return { useLanguage: () => ({ t: en, language: "en" }) }
})
vi.mock("@/components/ui/AiConsentModal", () => ({ AiConsentModal: () => null }))
vi.mock("@/components/monetization/UpgradeModal", () => ({ UpgradeModal: () => null }))

it("saves a manual entry without a document, AI consent or a processing screen", async () => {
    const { container } = render(<AddPolicyClient manual hasAiConsent={false} deepAnalysisAvailable={false}
        deepAnalysisPlan="Family" insurers={[{ id: "1", name: "QA" }]}
        types={[{ id: "1", slug: "motor", name: "Motor" }]} />)
    const form = container.querySelector("form")!
    expect(form.querySelector('input[type="file"]')).toBeNull()
    expect(form.checkValidity()).toBe(false)
    for (const [name, value] of Object.entries({
        insurerName: "QA", lineOfBusiness: "motor", policyNumber: "QA-123",
        startDate: "2026-01-01", endDate: "2026-01-01", premiumAmount: "420.50",
    })) fireEvent.change(form.elements.namedItem(name) as HTMLElement, { target: { value } })
    expect(form.checkValidity()).toBe(false)
    fireEvent.change(form.elements.namedItem("endDate") as HTMLElement, { target: { value: "2026-12-31" } })
    expect(form.checkValidity()).toBe(true)
    fireEvent.submit(form)
    await waitFor(() => expect(push).toHaveBeenCalledWith("/wallet"))
    const data = createPolicy.mock.calls[0][0]
    expect(data.get("premiumAmount")).toBe("420.50")
    expect(data.has("file")).toBe(false)
})
