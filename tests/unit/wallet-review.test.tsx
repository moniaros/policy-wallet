import { describe, it, expect, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { WalletReview } from "@/components/wallet/WalletReview"
import type { Policy } from "@/components/wallet/types"
import { buildPortfolioReview } from "@/lib/wallet/portfolio-review"
import { premiumChange, reminderFile } from "@/lib/wallet/review-tools"
import { getTranslations } from "@/lib/i18n"

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", t: getTranslations("en") }) }))
const now = new Date("2026-07-12T12:00:00Z")
const policy = (id: string, plate = "ABC 1234"): Policy => ({
    id, policyNumber: id, insurerName: "Example", insurerLogo: null, documents: [], sharedWithAgents: [],
    coverageHighlights: [], lastUpdated: "", lineOfBusiness: "motor", status: "active",
    startDate: "2026-01-01", endDate: "2026-12-31", premiumAmount: 420, premiumCurrency: "EUR",
    acordData: {
        vehicle: { plateNumber: plate },
        coverages: [
            { name: "Glass", status: "included", limit: "€700", deductible: "€50" },
            { name: "Flood", status: "optional_not_taken" }, { name: "Fire", status: "excluded" },
            { name: "Theft" }, { name: "XXXX", status: "included" }, null,
        ],
        perksAndBenefits: [{ perkType: "assistance", name: { en: "Towing", el: "Ρυμούλκηση" }, usageLimit: "Once" }],
    },
})

describe("wallet review", () => {
    it("matches explicit cover on the same vehicle only and collapses repeat uploads", () => {
        const second = policy("B", "ABC1234")
        second.acordData.coverages[0] = { name: "GLASS", status: "optional_taken" }
        const review = buildPortfolioReview([policy("A"), policy("A"), second, policy("C", "ABC1235"), policy("D", "XXXX"), policy("E", "XXXX")], "en", now)
        expect(review.rows).toHaveLength(5)
        expect(review.pairs).toEqual([{ left: 0, right: 1, shared: ["Glass"] }])
        expect(review.rows[0].covers.map(v => v.status)).toEqual(["included", "excluded", "excluded", "unknown"])
    })
    it("ignores expired, cancelled and future contracts, orders dates in Athens and localizes benefits", () => {
        const p = policy("A")
        p.acordData.policy = { renewalDate: "2026-11-30", premiumFrequency: "monthly" }
        const review = buildPortfolioReview([p, { ...policy("B"), endDate: "2025-01-01" },
            { ...policy("C"), status: "cancelled" }, { ...policy("D"), startDate: "2026-12-01" }], "el", now)
        expect(review.dates.map(d => d.date)).toEqual(["2026-11-30", "2026-12-31"])
        expect(review.rows[0].perks[0].name).toBe("Ρυμούλκηση")
        expect(review.rows[0].premium).toBe(420)
    })
    it("compares whole terms in cents", () => {
        expect(premiumChange(120.12, "100,10")).toEqual({ difference: 20.02, percent: 0.2 })
        expect(premiumChange(90, "100")?.difference).toBe(-10)
        for (const invalid of ["0", "12,345", "-10", "1e6"]) expect(premiumChange(100, invalid)).toBeNull()
    })
    it("exports a private timed reminder without policy data", () => {
        const file = reminderFile("2026-11-18", "el", now)
        expect(file).toContain("DTSTART:20261118T090000")
        expect(file).toContain("BEGIN:VALARM")
        expect(file).toContain("CLASS:PRIVATE")
        expect(() => reminderFile("2026-02-31", "en")).toThrow()
    })
    it("explains missing coverage without directing manual entries to an absent document", () => {
        const entry = policy("manual")
        entry.acordData = null
        render(<WalletReview review={buildPortfolioReview([entry], "en", now)} />)
        fireEvent.click(screen.getByRole("button", { name: /^Coverage/ }))
        expect(screen.getByText(/No document attached/)).toBeVisible()
    })
    it("finds coverage, opens the matching pair and shows the previous-price difference", () => {
        const compare = vi.fn()
        render(<WalletReview review={buildPortfolioReview([policy("A"), policy("B")], "en", now)} compare={compare} />)
        fireEvent.click(screen.getByRole("button", { name: /^Coverage/ }))
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "flood" } })
        expect(screen.getAllByText("Excluded or not selected")).toHaveLength(2)
        fireEvent.click(screen.getByRole("button", { name: /Overlap & cost/ }))
        fireEvent.click(screen.getByText("Compare these policies"))
        expect(compare).toHaveBeenCalledWith(["A", "B"])
        fireEvent.change(screen.getAllByLabelText(/Previous premium/)[0], { target: { value: "400" } })
        expect(screen.getByText(/More this term/)).toHaveTextContent("5%")
    })
    it("qualifies an unverified check-up and points to reminder settings", () => {
        const p = policy("H")
        p.lineOfBusiness = "health"
        p.acordData.health = { annualCheckupIncluded: true }
        render(<WalletReview review={buildPortfolioReview([p], "en", now)} />)
        fireEvent.click(screen.getByRole("button", { name: /Perks & dates/ }))
        expect(screen.getByText(/Confirm eligibility/)).toBeVisible()
        expect(screen.getByText("Manage check-up reminders")).toHaveAttribute("href", "/wellness")
        expect(screen.getByText("Towing")).toBeVisible()
    })
})
