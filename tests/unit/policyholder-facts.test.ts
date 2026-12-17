import { describe, expect, it } from "vitest"
import { effectiveEndInput, policyOrigin, premiumComparison, termPremium } from "@/lib/wallet/policy-facts"

describe("the same policy facts on every surface", () => {
    it("prefers the edited row over an old reading and never infers a missing premium", () => {
        const old = { acordData: { policy: { premium: { amount: 320 } } } }
        expect(termPremium({ ...old, premiumAmount: 215.25 })).toBe(215.25)
        for (const premiumAmount of [undefined, null, 0, "0", -1, "N/A"]) {
            expect(termPremium({ ...old, premiumAmount })).toBeNull()
            expect(premiumComparison([{ premiumAmount }, { premiumAmount: 15 }]).total).toBeNull()
        }
    })
    it("does not rank or sum mixed currencies", () => {
        const p = { premiumAmount: 85.25, premiumCurrency: "USD" }
        expect(premiumComparison([p, { ...p, premiumCurrency: "EUR" }])).toMatchObject({ currency: null, total: null })
        expect(premiumComparison([p, p])).toMatchObject({ currency: "USD", total: 170.5 })
    })
    it("a corrected expiry survives older evidence and gives way to a later renewal", () => {
        const renewalHistory = [{ endDate: "2027-01-31" }]
        const p = { endDate: "2027-01-27", acordData: { policy: { expirationDate: "2026-01-31" },
            renewalHistory, dateCorrection: { end: "2027-01-27", renewalCount: 1 } } }
        expect(effectiveEndInput(p)).toBe("2027-01-27")
        renewalHistory.push({ endDate: "2028-01-31" })
        expect(effectiveEndInput(p)).toBe("2028-01-31")
    })
    it("does not call an absent record a manual entry or an AI reading confirmed", () => {
        expect(policyOrigin({})).toBe("unknown")
        expect(policyOrigin({ acordData: { entryMethod: "manual" } })).toBe("manual")
        expect(policyOrigin({ acordData: { extraction: {} } })).toBe("extracted")
        expect(policyOrigin({ acordData: { editedBy: "owner", extraction: {} } })).toBe("edited")
        expect(policyOrigin({ reviewState: "confirmed" })).toBe("confirmed")
    })
})
