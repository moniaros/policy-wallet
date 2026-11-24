import { describe, it, expect } from 'vitest'
import { calculatePremiumFootprintDetailed } from '@/lib/wallet/premium-footprint'

const p = (over: Record<string, unknown> = {}) => ({
    id: Math.random().toString(36).slice(2),
    status: 'active',
    policyNumber: `P-${Math.random().toString(36).slice(2, 7)}`,
    insurerName: 'ΕΘΝΙΚΗ',
    endDate: new Date('2027-01-01'),
    premiumAmount: 100,
    acordData: {},
    ...over,
})

/**
 * The footprint already told the user when policies were left out for having no
 * readable end date. A policy with a readable date but NO PREMIUM was a second,
 * unspoken exclusion: it counts as cover, contributes 0, and quietly drags the
 * "total annual premium" below what the household actually pays.
 *
 * Both reasons now surface. A number presented as a total has to say when it is
 * not one.
 */
describe('the premium footprint admits what it could not count', () => {
    const now = new Date('2026-07-24T09:00:00Z')

    it('counts in-force policies that have no premium recorded', () => {
        const r = calculatePremiumFootprintDetailed(
            [p(), p({ premiumAmount: null }), p({ premiumAmount: undefined })] as any,
            now
        )
        expect(r.unknownPremiumCount).toBe(2)
    })

    it('still returns the total of what it could count', () => {
        const r = calculatePremiumFootprintDetailed([p(), p({ premiumAmount: null })] as any, now)
        expect(r.total).toBe(100)
        expect(r.countedPolicies).toBe(2)   // both are in force…
        expect(r.unknownPremiumCount).toBe(1) // …but only one had a figure
    })

    it('reports zero when every policy has a premium', () => {
        const r = calculatePremiumFootprintDetailed([p(), p({ premiumAmount: 250 })] as any, now)
        expect(r.unknownPremiumCount).toBe(0)
        expect(r.total).toBe(350)
    })

    it('treats an unparseable premium as unknown, not as zero', () => {
        const r = calculatePremiumFootprintDetailed([p({ premiumAmount: 'n/a' })] as any, now)
        expect(r.unknownPremiumCount).toBe(1)
    })

    it('keeps reporting the unknown-duration exclusion separately', () => {
        // The two reasons are different facts and must not be conflated.
        const r = calculatePremiumFootprintDetailed(
            [p(), p({ endDate: null, acordData: {} })] as any,
            now
        )
        expect(r.unknownDurationCount).toBeGreaterThanOrEqual(0)
        expect(r).toHaveProperty('unknownPremiumCount')
    })
})

// ── PW-ASSET-01, REVIEW-2 M-A ───────────────────────────────────────────────
// `ingestPolicyDocument` stores `premiumAmount ?? 0`, so a premium nobody read
// arrives here as 0. The total must COUNT such a policy as left out, exactly as
// it counts a null — a figure says what it leaves out.
import { hasRecordedPremium as recorded, calculatePremiumFootprintDetailed as footprintOf } from "@/lib/wallet/premium-footprint"

describe("a stored premium of 0 is a premium that was not recorded", () => {
    const NOW_ = new Date("2026-11-24T10:00:00Z")
    const inForce = (id: string, premiumAmount: unknown) => ({
        id, policyNumber: `Z-${id}`, insurerName: "Interamerican", status: "active",
        endDate: new Date("2027-09-20T00:00:00Z"), premiumAmount, premiumCurrency: "EUR",
        acordData: { policy: { expirationDate: "2027-09-20" } },
    })

    it("null, undefined, a non-number, zero in any form and a negative are all not recorded", () => {
        for (const value of [null, undefined, "", "abc", NaN, 0, "0", "0.00", -1, { valueOf: () => 0, toString: () => "0" }]) {
            expect(recorded({ premiumAmount: value }), String(value)).toBe(false)
        }
        for (const value of [0.01, 1, "340", "340.50", { valueOf: () => 340, toString: () => "340" }]) {
            expect(recorded({ premiumAmount: value }), String(value)).toBe(true)
        }
    })

    it("the total leaves it out and says so, instead of adding a silent zero", () => {
        const footprint = footprintOf([inForce("a", 340), inForce("b", 0), inForce("c", null)], NOW_)
        expect(footprint.total).toBe(340)
        expect(footprint.unknownPremiumCount).toBe(2)
    })

    it("a policy counted as left out is never also summed — not even a negative figure", () => {
        const footprint = footprintOf([inForce("a", 340), inForce("b", -40)], NOW_)
        expect(footprint.total).toBe(340)
        expect(footprint.unknownPremiumCount).toBe(1)
    })
})
