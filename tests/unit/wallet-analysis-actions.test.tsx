import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"
import { PolicyTable } from "@/components/wallet/PolicyTable"
import { PolicyWalletClient } from "@/components/wallet/PolicyWalletClient"
import type { Policy } from "@/components/wallet/types"
import { el } from "@/lib/i18n/translations/el"

const { push, run } = vi.hoisted(() => ({ push: vi.fn(), run: vi.fn() }))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push }), usePathname: () => "/wallet", useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/app/(protected)/wallet/actions", () => ({ runPolicyAnalysis: run, deletePolicy: vi.fn() }))
vi.mock("@/app/onboarding/actions", () => ({ dismissTour: vi.fn(), completeOnboardingStep: vi.fn() }))

const policy: Policy = {
    id: "p1", policyNumber: "PL-120", insurerName: "Example", insurerLogo: null,
    status: "active", lineOfBusiness: "health", lastUpdated: "", startDate: "2026-01-01", endDate: "2027-01-01",
    documents: [], sharedWithAgents: [], coverageHighlights: [], analysisAction: "document",
}

function wallet(node: React.ReactNode) {
    return render(<LanguageProvider><TranslationsProvider>{node}</TranslationsProvider></LanguageProvider>)
}

describe("wallet actions", () => {
    it("opens the documents section from the card even when no file has been attached", () => {
        wallet(<PolicyWalletClient policies={[policy]} />)
        expect(screen.queryByRole("button", { name: el.dashboard.runAnalysis })).toBeNull()
        fireEvent.click(screen.getAllByRole("button", { name: el.wallet.documents })[0])
        expect(push).toHaveBeenCalledWith("/wallet/p1?section=documents#documents")
    })

    it("names the required plan and never starts a job when exploring it", async () => {
        wallet(<PolicyWalletClient policies={[{ ...policy, analysisAction: { plan: "Family" } }]} />)
        fireEvent.click(screen.getAllByRole("button", { name: el.wallet.analysisPlanAction.replace("{plan}", "Family") })[0])
        expect(run).not.toHaveBeenCalled()
        await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible())
    })

    it("keeps the row menu keyboard accessible and excludes owner actions on a shared row", () => {
        const documents = vi.fn()
        wallet(<PolicyTable policies={[{ ...policy, analysisAction: { plan: "Family" }, ownerActions: false }]}
            onRunAnalysis={run} onViewDocuments={documents} onShare={vi.fn()} onDelete={vi.fn()} />)
        const button = screen.getByRole("button", { name: el.wallet.columns.actions })
        fireEvent.click(button)
        const items = screen.getAllByRole("menuitem")
        expect(items).toHaveLength(2)
        expect(items[0]).toHaveFocus()
        fireEvent.keyDown(items[0], { key: "ArrowUp" })
        expect(items[1]).toHaveFocus()
        fireEvent.keyDown(items[1], { key: "Escape" })
        expect(button).toHaveFocus()
        fireEvent.click(button)
        fireEvent.click(screen.getByRole("menuitem", { name: el.wallet.documents }))
        expect(documents).toHaveBeenCalledWith(policy.id)
    })
})
