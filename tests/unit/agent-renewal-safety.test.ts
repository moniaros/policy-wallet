import { expect, it } from "vitest"
import { analysisSources, selectSourceDocument } from "@/lib/wallet/renewal-chain"
import { compareTerms, unreadTerms } from "@/lib/agent/renewal-review"
import { premiumTotals, formatTotals } from "@/lib/agent/premium-totals"

const schedule = { id: "s", source: "agent", documentKind: "policy_schedule", effectiveFrom: new Date("2025-12-22"), uploadedAt: new Date(), extractionCache: null }
const offer = { ...schedule, id: "o", documentKind: "renewal_notice", effectiveFrom: new Date("2026-12-22") }

it("keeps a professional offer out of in-force analysis and allows explicit owner renewals", () => {
    expect(selectSourceDocument(analysisSources([offer, schedule]))).toBe(schedule)
    expect(selectSourceDocument(analysisSources([offer]))).toBeUndefined()
    expect(selectSourceDocument(analysisSources([{ ...offer, source: "policyholder" }, schedule]))?.id).toBe("o")
})
it("reads only missing comparison sources and withholds mismatched reports", () => {
    const cached = { ...offer, extractionCache: { extraction: { policyNumber: "QR-2026-02" } } }
    expect(unreadTerms([schedule, cached])).toEqual([schedule])
    expect(unreadTerms([schedule])).toEqual([])
    expect(compareTerms([schedule, cached], "QR-2026-01")).toMatchObject({ mismatch: true, pair: false, delta: null })
})
it("never labels dollar premiums as euros or adds them together", () => {
    const totals = premiumTotals(["usd", "EUR", "USD", "unknown"].map(premiumCurrency => ({ premiumCurrency, premiumAmount: 500 })))
    expect(totals).toEqual([{ currency: "EUR", amount: 500 }, { currency: "USD", amount: 1000 }])
    expect(formatTotals(totals, "en")).toContain("$")
})
it("flags a changed currency or payment frequency without inventing a price delta", () => {
    const terms = (currency: string, frequency: string) => ({
        extraction: { acordData: { policy: { premium: { currency, frequency, amount: 100 } } } },
    })
    expect(compareTerms([
        { ...schedule, extractionCache: terms("EUR", "annual") },
        { ...offer, extractionCache: terms("USD", "monthly") },
    ])).toMatchObject({ basisChanges: ["currency", "frequency"], hasChanges: true, delta: null })
})
