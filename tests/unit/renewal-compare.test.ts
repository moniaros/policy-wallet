import { describe, it, expect } from "vitest"
import { differentialFromDocuments } from "@/lib/wallet/renewal-compare"

const doc = (id: string, uploaded: string, effective: string | null, acord: unknown) => ({
    id, documentKind: null, uploadedAt: new Date(uploaded), effectiveFrom: effective ? new Date(effective) : null,
    extractionCache: acord === undefined ? null : { version: "v", extraction: { acordData: acord } },
})

describe("differentialFromDocuments (spec v2 §10.3)", () => {
    it("needs two READ documents — one, or two without extraction, is nothing to compare", () => {
        expect(differentialFromDocuments([doc("a", "2026-01-01", null, { policy: { premium: { amount: 100, currency: "GBP" }, premiumFrequency: "annual" } })])).toBeNull()
        expect(differentialFromDocuments([doc("a", "2026-01-01", null, undefined), doc("b", "2026-02-01", null, undefined)])).toBeNull()
    })
    it("orders by the period covered, not by upload time", () => {
        const late = doc("old", "2026-06-01", "2025-01-01", { policy: { premium: { amount: 100, currency: "GBP" }, premiumFrequency: "annual" } })
        const early = doc("new", "2026-01-01", "2026-01-01", { policy: { premium: { amount: 120, currency: "GBP" }, premiumFrequency: "annual" } })
        const diff = differentialFromDocuments([early, late])
        expect(diff?.before?.id).toBe("old")
        expect(diff?.after?.id).toBe("new")
        expect(diff?.delta).toBe(20)
    })
})

describe("policyholder renewal evidence", () => {
    const term = (year: number, currency: string, premium: number, glass?: boolean) => ({
        ...doc(String(year), year + "-01-01", year + "-01-01", {
            policy: { premium: { amount: premium, currency }, policyNumber: "TERM-101", premiumFrequency: "annual" },
            vehicle: { glassBreakage: glass, deductible: 150 },
            extraction: { notes: "private processing notes" },
            insured: { name: "private name" },
        }),
        documentKind: year === 2025 ? "policy_schedule" : "renewal_notice",
    })
    const before = term(2025, "GBP", 412.45, true)
    const after = term(2026, "GBP", 500.62, false)
    it("preserves pennies and the two sources while excluding invoices and private fields", () => {
        const c = differentialFromDocuments([before, after, { ...term(2027, "USD", 888), documentKind: "invoice" }], "TERM-101")
        expect(c).toMatchObject({
            before: { id: "2025", currency: "GBP" }, after: { id: "2026", currency: "GBP" },
            delta: 88.17, changed: ["glass"],
        })
        expect(JSON.stringify(c)).not.toContain("private")
    })
    it("does not compare different currencies, different numbers or ambiguous periods", () => {
        for (const currency of ["USD", ""]) {
            expect(differentialFromDocuments([before, term(2026, currency, 500)], "TERM-101")?.delta).toBeNull()
        }
        expect(differentialFromDocuments([before, after], "DIFFERENT")?.delta).toBeNull()
        expect(differentialFromDocuments([before, after, after], "TERM-101")?.delta).toBeNull()
        expect(differentialFromDocuments([before, { ...after, documentKind: "certificate" }])).toBeNull()
    })
    it("keeps an omitted term distinct from an explicit withdrawal", () => {
        const c = differentialFromDocuments([before, term(2026, "GBP", 500.62)], "TERM-101")
        expect(c?.changed).not.toContain("glass")
        expect(c?.partial).toBe(true)
    })
})
