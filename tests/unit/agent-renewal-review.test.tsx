import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { compareTerms, reviewWindow } from "@/lib/agent/renewal-review"
import { enrichExtractionPayload } from "@/lib/services/ai/extraction-enrichment"
import { ReviewClient } from "@/app/(protected)/renewals/review/ReviewClient"

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en" }) }))

function documentFor(year: number, price: number | null, currency = "EUR", frequency = "annual", glass?: boolean) {
    return {
        id: String(year), effectiveFrom: new Date(year + "-01-01"), uploadedAt: new Date(2030 - year, 1),
        documentKind: "policy_schedule", extractionCache: { extraction: { premiumAmount: 0, acordData: {
            policy: { premium: { amount: price, currency }, premiumFrequency: frequency },
            vehicle: { glassBreakage: glass, deductible: year === 2025 ? 200 : 300 },
            policyholder: { taxId: "private identifier" },
        } } },
    }
}
const first = documentFor(2025, 100, "EUR", "annual", true)
const last = documentFor(2026, 125, "EUR", "annual", false)
describe("broker renewal review", () => {
    it("preserves actual currency and distinguishes zero from silence through enrichment", () => {
        for (const premiumAmount of [null, 0, 100]) {
            const result = enrichExtractionPayload({ premiumAmount, premiumCurrency: "usd" })
            expect(result.acordData.policy.premium).toMatchObject({ amount: premiumAmount, currency: "USD" })
        }
    })
    it("orders by term, ignores invoices, and limits the serialized evidence", () => {
        const c = compareTerms([last, first, documentFor(2024, 99), { ...documentFor(2027, 0), documentKind: "invoice" }])
        expect(c).toMatchObject({ delta: 25, percent: 0.25, changed: ["excess", "glass"], needsEvidence: false })
        expect(JSON.stringify(c)).not.toContain("private identifier")
    })
    it("never treats an omitted term as a removal or missing premium as zero", () => {
        const c = compareTerms([first, documentFor(2026, null)])
        expect(c.changed).toEqual(["excess"])
        expect(c.delta).toBeNull()
        expect(c.needsEvidence).toBe(true)
    })
    it("withholds unsafe arithmetic", () => {
        for (const other of [documentFor(2026, 125, "USD"), documentFor(2026, 125, ""), documentFor(2026, 125, "EUR", "monthly"),
            documentFor(2026, 125, "EUR", ""), { ...last, effectiveFrom: null }, first]) {
            expect(compareTerms([first, other]).delta).toBeNull()
        }
        expect(compareTerms([first, last, last]).ambiguous).toBe(true)
        expect(compareTerms([documentFor(2025, 0), last])).toMatchObject({ delta: 125, percent: null })
        expect(compareTerms([first, documentFor(2026, 99.99)]).delta).toBe(-0.01)
    })
    it("includes today and day 60 in Athens, keeping unknown dates separate", () => {
        const now = new Date("2026-12-14T22:30:00Z")
        expect([null, ...["2026-12-14", "2026-12-15", "2027-02-13", "2027-02-14"].map(d => new Date(d))]
            .map(d => reviewWindow(d, now))).toEqual(["unknown", "past", "due", "due", "later"])
    })
    it("filters the page, links both sources and opens the agent's review route", () => {
        const row = { id: "p", customerId: "owner", customer: "Alex", insurer: "Company", number: "123",
            branch: "motor", expiry: "2026-12-31", comparison: compareTerms([first, last]) }
        render(<ReviewClient rows={[row, { ...row, customer: "Jo", id: "q", comparison: compareTerms([]) }]}
            page={1} pages={2} period="due" counts={{ due: 26, unknown: 0, past: 0, later: 2 }} />)
        fireEvent.click(screen.getByText("Changes (1)"))
        expect(screen.queryByText("Jo")).toBeNull()
        fireEvent.click(screen.getByText("Compare"))
        expect(screen.getByText("Open policy").getAttribute("href")).toBe("/customers/owner/policy/p")
        for (const id of ["2025", "2026"]) expect(document.querySelector(`a[href="/api/v1/policies/p/documents/${id}"]`)).toBeTruthy()
        fireEvent.click(screen.getByText("Needs evidence (1)"))
        expect(screen.getByText("Jo")).toBeTruthy()
    })
})
