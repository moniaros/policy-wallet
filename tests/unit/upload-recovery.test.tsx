import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"
import { en } from "@/lib/i18n/translations/en"

const api = vi.hoisted(() => ({
    createPolicy: vi.fn(async () => ({ success: true, policyId: "test-policy" })),
    getPolicyAnalysisStatus: vi.fn(),
    getPolicyReviewData: vi.fn(),
    runPolicyAnalysis: vi.fn(async () => ({ success: true })),
    push: vi.fn(),
}))
const polling = vi.hoisted(() => vi.fn())
vi.mock("@/hooks/usePolling", () => ({ usePolling: polling, ANALYSIS_POLL_TIMEOUT_MS: 300000 }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: api.push }) }))
vi.mock("@/app/(protected)/wallet/actions", () => api)
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: en, language: "en" }) }))
vi.mock("@/components/ui/AiConsentModal", () => ({ AiConsentModal: () => null }))
vi.mock("@/components/monetization/UpgradeModal", () => ({ UpgradeModal: () => null }))

afterEach(() => { cleanup(); vi.clearAllMocks() })
const copy = en.wallet.review
const latest = () => polling.mock.calls.at(-1)!
async function upload(paid = false) {
    const { container } = render(<AddPolicyClient initialExtraction={paid ? undefined : "available"}
        hasAiConsent deepAnalysisAvailable={paid} deepAnalysisPlan="Family" insurers={[]}
        types={[{ id: "1", slug: "motor", name: "Motor" }]} />)
    fireEvent.change(container.querySelector("#file-upload")!, {
        target: { files: [new File(["test"], "qa.pdf", { type: "application/pdf" })] },
    })
    fireEvent.submit(container.querySelector("form")!)
    await waitFor(() => expect(latest()[1].enabled).toBe(true))
}

it.each([[false, true], [true, true], [false, false]])("offers a new upload only when eligible (paid %s, claimed %s)", async (paid, initialClaimed) => {
    await upload(paid)
    api.getPolicyAnalysisStatus.mockResolvedValueOnce({ error: "Not found", initialClaimed })
    await act(latest()[0])
    expect(screen.getByRole("heading", { level: 1 })).toBe(document.activeElement)
    expect(screen.queryByText(copy.skipForNow)).toBeNull()
    expect(Boolean(screen.queryByText(copy.uploadAgain))).toBe(paid || !initialClaimed)
    expect(screen.getByText(en.wallet.manualEntry).closest("a")?.getAttribute("href")).toBe("/wallet/add?method=manual")
    expect(latest()[1].enabled).toBe(false)
})

it("recovers a dropped status check without uploading again or retrying spent AI", async () => {
    await upload()
    api.getPolicyAnalysisStatus.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ status: "action_needed", initialClaimed: true })
    api.getPolicyReviewData.mockResolvedValueOnce({ status: "action_needed" })
    await act(latest()[0])
    expect(screen.getByRole("alert").textContent).toBe(copy.checkFailed)
    fireEvent.click(screen.getByText(copy.checkStatus))
    await screen.findByText(copy.savedFree)
    expect(screen.queryByText(copy.tryAgain)).toBeNull()
    expect(api.createPolicy).toHaveBeenCalledTimes(1)
})

it("pauses after five minutes and handles an expired session on recheck", async () => {
    await upload()
    expect(latest()[1].timeoutMs).toBe(300000)
    act(latest()[1].onTimeout)
    expect(screen.getByRole("alert").textContent).toBe(copy.checkDelayed)
    expect(latest()[1].enabled).toBe(false)
    api.getPolicyAnalysisStatus.mockResolvedValueOnce({ error: "Unauthorized" })
    fireEvent.click(screen.getByText(copy.checkStatus))
    await screen.findByText(copy.checkSession)
    expect(latest()[1].enabled).toBe(false)
    expect(api.createPolicy).toHaveBeenCalledTimes(1)
})

it.each([true, false])("opens a completed analysis without starting another run (completed %s)", async analysisComplete => {
    await upload(true)
    api.getPolicyAnalysisStatus.mockResolvedValueOnce({ status: "active" })
    api.getPolicyReviewData.mockResolvedValueOnce({ status: "active", analysisComplete, policyNumber: "EXAMPLE-123", lineOfBusiness: "motor" })
    await act(latest()[0])
    fireEvent.click(screen.getByText(en.dashboard.runAnalysis))
    await waitFor(() => expect(api.push).toHaveBeenCalledWith(
        analysisComplete ? "/wallet/test-policy?section=coverage#coverage" : "/wallet/test-policy"
    ))
    expect(api.runPolicyAnalysis).toHaveBeenCalledTimes(analysisComplete ? 0 : 1)
})
