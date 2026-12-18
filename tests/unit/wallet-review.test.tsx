import { describe, it, expect, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { WalletReview } from "@/components/wallet/WalletReview"
import type { Policy } from "@/components/wallet/types"
import { buildPortfolioReview } from "@/lib/wallet/portfolio-review"
import { monthlyReviewFile, premiumChange, reminderFile, suggestedTime } from "@/lib/wallet/review-tools"
import { getTranslations } from "@/lib/i18n"

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", t: getTranslations("en") }) }))
const interaction = vi.hoisted(() => vi.fn(async (_kind: string) => {}))
vi.mock("@/app/(protected)/review/actions", () => ({ interaction }))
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
        expect(review.rows[0].covers.map(v => v.status)).toEqual(["included", "notTaken", "excluded", "unknown"])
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
    it("uses the same structured terms in the portfolio as the policy detail, without repeating exclusions", () => {
        const p = policy("A")
        p.acordData.policy = { currency: "GBP" }
        p.acordData.exclusions = ["Fire", "Wear"]
        p.acordData.coverages[0].limits = [{ basis: "per_item", amount: 125.36, currency: "USD" }]
        p.acordData.coverages[0].deductibles = [{ basis: "per_event", percent: 5, minimum: 10.44, maximum: 99.87 }]
        const row = buildPortfolioReview([p], "en", now).rows[0]
        expect(row.covers[0].limit).toContain("$125.36")
        expect(row.covers[0].deductible).toContain("5% · minimum £10.44 · maximum £99.87")
        expect(row.exclusions).toEqual(["Wear"])
    })
    it("compares whole terms in cents", () => {
        expect(premiumChange(120.12, "100,10")).toEqual({ difference: 20.02, percent: 0.2 })
        expect(premiumChange(90, "100")?.difference).toBe(-10)
        for (const invalid of ["0", "12,345", "-10", "1e6"]) expect(premiumChange(100, invalid)).toBeNull()
    })
    it("keeps explicit renewal and expiry on the same day in a single reminder", () => {
        const p = policy("R")
        p.acordData.policy = { renewalDate: "2026-12-31" }
        expect(buildPortfolioReview([p], "en", now).dates).toEqual([
            { index: 0, date: "2026-12-31", kind: "combined" },
        ])
    })
    it("rejects stale times and dates beyond the deadline without moving the alert into tomorrow", () => {
        const late = new Date("2026-12-17T17:10:00")
        expect(suggestedTime("2026-12-17", late)).toBe("17:20")
        expect(suggestedTime("2026-12-18", late)).toBe("09:00")
        expect(suggestedTime("2026-12-17", new Date("2026-12-17T23:55:00"))).toBe("")
        expect(() => reminderFile("2026-12-17", "en", late)).toThrow()
        expect(() => reminderFile("2026-12-18", "en", late, "renewal", "2026-12-17")).toThrow()
    })
    it.each(["en", "el"] as const)("starts one private year of monthly reviews on the next local first (%s)", language => {
        const file = monthlyReviewFile(language, new Date("2026-12-31T23:55:00"))
        expect(file).toContain("DTSTART:20270101T090000")
        expect(file).toContain("RRULE:FREQ=MONTHLY;COUNT=12;BYMONTHDAY=1")
        expect(file).toContain("CLASS:PRIVATE")
        expect(file).toContain("URL:https://www.policywallet.gr/wallet#monthly-review")
        expect(file).not.toMatch(/Example|ABC 1234|check-up|€420/)
        expect(file.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true)
        if (language === "en") expect(file.replaceAll("\r\n ", "")).toContain("coming up\\, compare")
        expect(reminderFile("2026-11-18", language, now)).not.toContain("RRULE")
    })
    it("links to the first actual deadline and keeps reminder creation opt-in", () => {
        const soon = { ...policy("B"), endDate: "2026-09-01" }
        render(<WalletReview review={buildPortfolioReview([policy("A"), soon], "en", now)} />)
        const link = screen.getByRole("link", { name: /Cover ends/ })
        expect(link).toHaveAttribute("href", "/wallet/B?section=dates#dates")
        expect(link).toHaveTextContent("€420.00")
        expect(screen.getByText("Remind me monthly").closest("details")).not.toHaveAttribute("open")
    })
    it("separates the reminder from the deadline and folds Greek text at byte boundaries", () => {
        const file = reminderFile("2026-11-18", "el", now, "combined", "2026-12-31", "14:30")
        expect(file).toContain("DTSTART:20261118T143000")
        expect(file.replaceAll("\r\n ", "")).toContain("31/12/2026")
        expect(file.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true)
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
        expect(screen.getAllByText("Optional — not taken")).toHaveLength(2)
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "fire" } })
        expect(screen.getAllByText("Excluded")).toHaveLength(2)
        fireEvent.click(screen.getByRole("button", { name: /Overlap & cost/ }))
        fireEvent.click(screen.getByText("Compare these policies"))
        expect(compare).toHaveBeenCalledWith(["A", "B"])
        fireEvent.change(screen.getAllByLabelText(/Previous premium/)[0], { target: { value: "400" } })
        expect(screen.getByText(/More this term/)).toHaveTextContent("5%")
        fireEvent.click(screen.getByRole("button", { name: /Perks & dates/ }))
        fireEvent.click(screen.getByRole("button", { name: /Overlap & cost/ }))
        expect(screen.getAllByLabelText(/Previous premium/)[0]).toHaveValue("400")
        expect(screen.getAllByLabelText(/Previous premium/)[1]).toHaveValue("")
    })
    it("qualifies an unverified check-up and points to reminder settings", () => {
        const p = policy("H")
        p.lineOfBusiness = "health"
        p.acordData.health = { annualCheckupIncluded: true }
        render(<WalletReview review={buildPortfolioReview([p], "en", now)} />)
        fireEvent.click(screen.getByRole("button", { name: /Perks & dates/ }))
        expect(screen.getByText(/Confirm eligibility/)).toBeVisible()
        expect(screen.getByText("Manage check-up reminders")).toHaveAttribute("href", "/wellness#checkup-H")
        expect(screen.getByText("Towing")).toBeVisible()
    })
})

describe("first policy review", () => {
    it("records one comparison after valid input settles without sending the amounts", async () => {
        vi.useFakeTimers()
        interaction.mockClear()
        try {
            render(<WalletReview review={buildPortfolioReview([policy("A")], "en", now)} />)
            fireEvent.click(screen.getByRole("button", { name: /Premium comparison/ }))
            const input = screen.getByLabelText(/Previous premium/)
            fireEvent.change(input, { target: { value: "400" } })
            fireEvent.change(input, { target: { value: "400,123" } })
            await vi.advanceTimersByTimeAsync(600)
            expect(interaction).not.toHaveBeenCalled()
            fireEvent.change(input, { target: { value: "400,00" } })
            await vi.advanceTimersByTimeAsync(600)
            await vi.dynamicImportSettled()
            fireEvent.change(input, { target: { value: "450" } })
            await vi.advanceTimersByTimeAsync(600)
            expect(interaction.mock.calls).toEqual([["comparison"]])
        } finally {
            vi.useRealTimers()
        }
    })
    it("opens real coverage directly and remembers the hint only once", () => {
        const finish = vi.fn().mockResolvedValue(undefined)
        render(<WalletReview review={buildPortfolioReview([policy("A")], "en", now)} onFirstReview={finish} />)
        expect(screen.getByText(/Open Coverage to review/)).toBeVisible()
        expect(screen.queryByRole("dialog")).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: /^Coverage/ }))
        expect(screen.getByText(/Glass/)).toBeVisible()
        expect(screen.queryByText(/Open Coverage to review/)).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: /Premium comparison/ }))
        expect(screen.getByText(/requires two active policies/)).toBeVisible()
        expect(screen.queryByText(/No matching insured items/)).toBeNull()
        fireEvent.change(screen.getByLabelText(/Previous premium/), { target: { value: "400" } })
        expect(screen.getByText(/More this term/)).toHaveTextContent("5%")
        expect(finish).toHaveBeenCalledTimes(1)
    })
    it("opens the right entry when the premium is missing", () => {
        render(<WalletReview review={buildPortfolioReview([{ ...policy("A"), premiumAmount: undefined }], "en", now)} />)
        fireEvent.click(screen.getByRole("button", { name: /Premium comparison/ }))
        expect(screen.getByRole("link", { name: /Add the premium/ })).toHaveAttribute("href", "/wallet/A/edit?returnTo=%2Fwallet%23monthly-review#premiumAmount")
        expect(screen.queryByText(/Compare totals/)).toBeNull()
    })
    it("leads with dates for manual entries and still works when dismissal cannot be saved", () => {
        const entry = policy("manual")
        entry.acordData = null
        const finish = vi.fn().mockRejectedValue(new Error("offline"))
        render(<WalletReview review={buildPortfolioReview([entry], "en", now)} onFirstReview={finish} />)
        expect(screen.getByText(/Start with Perks/)).toBeVisible()
        fireEvent.click(screen.getByRole("button", { name: "Close" }))
        expect(screen.queryByText(/Start with Perks/)).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: /Perks & dates/ }))
        expect(screen.getByText("Notification settings")).toBeVisible()
        expect(finish).toHaveBeenCalledTimes(1)
    })
})
