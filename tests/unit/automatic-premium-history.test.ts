import { describe, expect, it } from "vitest"
import { premiumHistory } from "@/lib/wallet/premium-history"

function term(year: number, amount: number, overrides: Record<string, unknown> = {}) {
    return { id: String(year), uploadedAt: new Date(), effectiveFrom: new Date(year + "-01-01"), documentKind: "policy_schedule",
        extractionCache: { extraction: { acordData: { insured: { name: "private" }, policy: {
            policyNumber: "PH-1042", expirationDate: year + "-12-31", premiumFrequency: "annual",
            premium: { currency: "EUR", amount }, ...overrides,
        } } } } }
}
const a = term(2024, 510), b = term(2025, 575), c = term(2026, 632.5)
const number = "PH1042"
describe("premium history from an owner's attached documents", () => {
    it("orders the full chain, compares the last two and returns only price evidence", () => {
        const result = premiumHistory([b, a, c], number)
        expect(result.entries.map(r => r.amount)).toEqual([632.5, 575, 510])
        expect(result.change).toEqual({ amount: 57.5, percent: 0.1 })
        expect(JSON.stringify(result)).not.toMatch(/private|PH-1042|extractionCache/)
        expect(premiumHistory([a, b], number).change?.amount).toBe(65)
        expect(premiumHistory([b, term(2026, 499.99)], number).change?.amount).toBe(-75.01)
    })
    it("labels offers and never uses an offer as the previous paid schedule", () => {
        const offer = { ...c, documentKind: "renewal_notice" }
        expect(premiumHistory([b,offer],number).entries[0].notice).toBe(true)
        expect(premiumHistory([{ ...b, documentKind: "renewal_notice" },c], number).change).toBeNull()
    })
    it("ignores replaced, rejected and unrelated sources", () => {
        for (const ignored of [{ ...c, supersededById: "new" }, { ...c, validationStatus: "requires_review" },
            { ...c, validationStatus: "rejected" }, { ...c, documentKind: "invoice" }]) {
            expect(premiumHistory([b, ignored], number).entries).toHaveLength(1)
        }
    })
    it("withholds changes when identity, dating, amount or payment basis is uncertain", () => {
        for (const last of [term(2026, 0), term(2026, 550, { policyNumber: "PH-9000" }),
            term(2026, 550, { premium: { currency: "USD", amount: 550 } }), term(2026, 550, { premiumFrequency: "monthly" }),
            term(2026, 550, { expirationDate: "2026-06-30" }), term(2026, 550, { expirationDate: null }), term(2027, 700), b]) {
            expect(premiumHistory([a,b,last], number).change).toBeNull()
        }
        expect(premiumHistory([b,c], null).entries).toHaveLength(0)
    })
})
