import { fireEvent, render, screen } from "@testing-library/react"
import { describe, it, expect, vi } from "vitest"
import { revenueProtection, portfolioDigest, type Exposure } from "@/lib/agent/portfolio"
import { compareTerms } from "@/lib/agent/renewal-review"
import { RenewalReport } from "@/app/(protected)/renewals/review/[id]/report/RenewalReport"
import { PortfolioOverview } from "@/app/(protected)/renewals/review/PortfolioOverview"

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en" }) }))
const now = new Date("2026-12-14T22:15:00Z")
const policy: Exposure = {
    id: "p1", ownerUserId: "owner", coverageEndDate: new Date("2026-12-15"), insurerName: "A",
    policyNumber: "100", premiumAmount: 1000, premiumCurrency: "EUR", lineOfBusiness: "motor", renewals: [],
}
const decided = { policyEndDate: policy.coverageEndDate!, status: "completed", outcome: "renewed_same_insurer", outcomeAt: now }

describe("agent portfolio", () => {
    it("keeps currencies and different customers separate, deduplicates uploads and excludes unknown amounts", () => {
        const r = revenueProtection([policy, { ...policy, id: "dup" },
            { ...policy, id: "usd", ownerUserId: "second", premiumCurrency: "USD", coverageEndDate: new Date("2027-01-01") },
            { ...policy, id: "empty", policyNumber: "101", premiumAmount: null },
            { ...policy, id: "large", policyNumber: "102", premiumAmount: 100001 },
            { ...policy, id: "unpriced", policyNumber: "103", premiumCurrency: null },
        ], { motor: 12 }, now)
        expect(r.totals).toMatchObject([{ currency: "EUR", commission: 120, urgent: 120, premium: 1000 },
            { currency: "USD", commission: 120, urgent: 0 }])
        expect(r.excluded).toBe(3)
        expect(r.retention).toBeNull()
    })
    it("separates past decisions from the new cycle and counts resolved outcomes this month", () => {
        const r = revenueProtection([{ ...policy, renewals: [decided] },
            { ...policy, policyNumber: "2", renewals: [{ ...decided, outcome: "lapsed", policyEndDate: new Date("2025-12-15") }] },
            { ...policy, policyNumber: "3", coverageEndDate: null, renewals: [{ ...decided, outcomeAt: new Date("2026-11-14") }] },
        ], null, now)
        expect(r).toMatchObject({ renewed: 1, lost: 1, retention: 50, totals: [{ count: 1, commission: 150 }] })
    })
    it("uses the full visible book, unresolved cycles and Athens dates for the weekly counts", () => {
        const days = ["2026-12-01", "2026-12-22", "2026-12-23"].map(d => new Date(d))
        expect(portfolioDigest([...Array(30).fill(policy), { ...policy, renewals: [decided] },
            { ...policy, coverageEndDate: null }, { ...policy, coverageEndDate: new Date("2027-02-14") }], days, now))
            .toEqual({ due: 30, urgent: 30, missing: 1, followUps: 2 })
    })
    it("links ranked commissions to the specific policy", () => {
        render(<PortfolioOverview suppressed={true} preview="<p>Weekly</p>" revenue={revenueProtection([policy], null, now)} pending={[]}
            labels={{ p1: "Insurer 100" }} digest={portfolioDigest([policy], [], now)} />)
        expect(screen.getByText("Weekly email is off.")).toBeTruthy()
        expect(screen.getByTitle("Preview weekly email").getAttribute("sandbox")).toBe("")
        expect(screen.getByText("Insurer 100").closest("a")?.getAttribute("href")).toBe("/renewals/review?focus=p1")
    })
    it("keeps document links and commissions out of the branded print view and requires confirmation", () => {
        const comparison = compareTerms([2025, 2026].map(year => ({
            id: "private-" + year, effectiveFrom: new Date(year + "-01-01"), uploadedAt: now, documentKind: "policy_schedule",
            extractionCache: { extraction: { acordData: { policy: { premium: { amount: year, currency: "EUR" }, premiumFrequency: "annual" } } } },
        })))
        const { container } = render(<RenewalReport comparison={comparison} prepared={now.toISOString()} number="100" insurer="A"
            branch="motor" expiry={null} brand={{ agency: "Demo agency", contact: "123", logo: null, color: "#446655" }} />)
        expect(container.innerHTML).not.toMatch(/private-|commission|\/api\//i)
        expect(screen.getByText("Demo agency")).toBeTruthy()
        const button = screen.getByRole("button") as HTMLButtonElement
        expect(button.disabled).toBe(true)
        fireEvent.click(screen.getByRole("checkbox"))
        expect(button.disabled).toBe(false)
        expect(screen.queryByText("Draft for review")).toBeNull()
    })
})
