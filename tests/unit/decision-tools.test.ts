import { describe, expect, it } from "vitest"
import { parseAmount } from "@/lib/decisions/amount"
import { checkClaim, claimVerdict, statedExcess } from "@/lib/decisions/claim-check"
import { renewalDecisionSchema } from "@/lib/decisions/records"
import { lowest, readOffer } from "@/lib/decisions/renewal-offer"
import { addMonths, insuranceYear, termMonths, type YearPolicy } from "@/lib/decisions/year"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { policyFacts, type CoverFact } from "@/lib/risk/policy-facts"

const offer = (over = {}) => ({ name: "", premium: 350, excess: 600, limit: null, cover: "unknown" as const, ...over })

describe("an offer against today's policy", () => {
    const today = { premium: 420, excess: 300, limit: 14_000 }
    it("shows the cheaper premium as the dearer year when something happens", () => {
        expect(readOffer(today, offer())).toMatchObject({ premiumChange: -70, quiet: 350, oneLoss: 950, evens: { saves: 70, risks: 300, direction: "higherExcess" } })
        expect(readOffer(today, offer()).evens!.terms).toBeCloseTo(300 / 70)
        expect(readOffer(today, offer({ premium: 500, excess: 0 })).evens).toMatchObject({ saves: 80, risks: 300, direction: "lowerExcess" })
    })
    it("has no break-even when one offer is better, or equal, on both sides", () => {
        expect(readOffer(today, offer({ excess: 200 })).evens).toBeNull()
        expect(readOffer(today, offer({ excess: 300 })).evens).toBeNull()
    })
    it("leaves an unknown figure unknown, and an excess of zero known", () => {
        expect(readOffer(today, offer({ excess: null }))).toMatchObject({ oneLoss: null, evens: null, limitChange: null })
        expect(readOffer(today, offer({ excess: 0 })).oneLoss).toBe(350)
    })
    it("names a lowest only when every option is known and one of them wins", () => {
        expect(lowest([420, 350])).toBe(1)
        expect(lowest([420, null])).toBeNull()
        expect(lowest([420, 420])).toBeNull()
        expect(lowest([420])).toBeNull()
    })
})

describe("claim, or pay it yourself", () => {
    const fact = (over: Partial<CoverFact> = {}): CoverFact => ({ state: "yes", cap: 10_000, unlimited: false, perMonth: null, waitingDays: null, coinsurance: null, deductible: null, note: null, ...over })
    const input = { damage: 900, excess: 300, rise: 60, years: 3 }
    const verdict = (f: CoverFact | null, over = {}) => claimVerdict(checkClaim(f, { ...input, ...over }))
    it("weighs the payment against the dearer years", () => {
        expect(checkClaim(fact(), input)).toMatchObject({ pays: { min: 600, max: 600 }, keeps: { min: 300, max: 300 }, riseTotal: 180, gain: { min: 420, max: 420 }, evenRise: 200 })
        expect(verdict(fact())).toBe("claimAhead")
        expect(verdict(fact(), { rise: 250 })).toBe("selfAhead")
    })
    it("never invents the rise, and says how large it may be", () => {
        const reading = checkClaim(fact(), { ...input, rise: null })
        expect(reading).toMatchObject({ riseTotal: null, gain: null, evenRise: 200 })
        expect(claimVerdict(reading)).toBe("riseUnknown")
    })
    it("does not promise cover the document does not state", () => {
        expect(checkClaim(fact({ state: "unstated" }), input).pays).toEqual({ min: 0, max: 600 })
        expect(verdict(fact({ state: "unstated" }))).toBe("depends")
        expect(verdict(null)).toBe("depends")
        // Even a dearer rise than the best payment settles it either way.
        expect(verdict(null, { rise: 500 })).toBe("selfAhead")
        expect(checkClaim(fact({ note: "contentsOnly" }), input).state).toBe("unstated")
    })
    it("asks for a missing excess instead of doubting stated cover", () => {
        expect(verdict(fact(), { excess: null })).toBe("excessUnknown")
        expect(verdict(fact(), { excess: 0 })).toBe("claimAhead")
    })
    it("says so when it is not covered or below the excess", () => {
        expect(verdict(fact({ state: "no" }))).toBe("notCovered")
        expect(verdict(fact(), { damage: 300 })).toBe("belowExcess")
    })
    it("keeps what is over the limit, and the person's share, with the person", () => {
        expect(checkClaim(fact({ cap: 400 }), input)).toMatchObject({ pays: { max: 400 }, keeps: { max: 500 }, overLimit: true })
        expect(checkClaim(fact({ coinsurance: 20 }), input).pays.max).toBe(480)
        expect(checkClaim(fact({ cap: 400, unlimited: true }), input).overLimit).toBe(false)
    })
    it("works out a percentage excess only when it is a share of the loss", () => {
        const d = (over: object) => fact({ deductible: { amount: null, percent: 10, percentOf: "loss", minimum: 200, maximum: null, ...over } as CoverFact["deductible"] })
        expect(statedExcess(d({}), 900)).toBe(200)
        expect(statedExcess(d({}), 5000)).toBe(500)
        expect(statedExcess(d({ percentOf: "sum" }), 5000)).toBeNull()
        expect(statedExcess(null, 5000)).toBeNull()
    })
})

describe("the insurance year", () => {
    const p = (over: Partial<YearPolicy> = {}): YearPolicy => ({ id: "a", title: "A", start: "2026-03-10", end: "2027-03-10", premium: 240, currency: "EUR", ...over })
    const today = "2026-12-26"
    it("repeats a half-year policy and counts a yearly one once", () => {
        const year = insuranceYear([p(), p({ id: "b", start: "2026-07-15", end: "2027-01-15", premium: 100 })], today)
        expect(year.total).toBe(440)
        expect(year.months.flatMap((m) => m.payments.map((x) => [x.policyId, x.day, x.first]))).toEqual([["b", "2027-01-15", true], ["a", "2027-03-10", true], ["b", "2027-07-15", false]])
        expect(year.heaviest).toBe("2027-03")
        expect(year.perMonth).toBeCloseTo(440 / 12)
    })
    it("counts what it could not add, instead of adding zero", () => {
        const year = insuranceYear([p(), p({ id: "b", premium: null }), p({ id: "c", currency: "USD" }), p({ id: "d", end: null })], today)
        expect(year).toMatchObject({ total: 240, currency: "EUR", unpriced: 1, otherCurrency: 1 })
        expect(year.undated.map((x) => x.id)).toEqual(["d"])
    })
    it("covers twelve months from today and leaves out what has ended", () => {
        const days = (end: string) => insuranceYear([p({ start: null, end })], today).months.flatMap((m) => m.payments).length
        expect([days("2026-12-25"), days("2026-12-26"), days("2027-12-25"), days("2027-12-26")]).toEqual([0, 1, 1, 0])
        expect(insuranceYear([], today)).toMatchObject({ total: 0, heaviest: null })
    })
    it("keeps the end of the month, and repeats nothing for a term it cannot read", () => {
        expect(addMonths("2027-08-31", 6)).toBe("2028-02-29")
        expect(termMonths("2026-07-15", "2027-01-15")).toBe(6)
        expect(termMonths("2026-01-01", "2026-01-16")).toBeNull()
        expect(termMonths(null, "2026-01-16")).toBeNull()
    })
})

describe("input", () => {
    it("reads Greek and English amounts", () => {
        expect(["1.138,27", "1,138.27", "420 €", "1.138", "12,5", "", "abc"].map(parseAmount)).toEqual([1138.27, 1138.27, 420, 1138, 12.5, null, null])
    })
    it("refuses more than three offers and an impossible day", () => {
        const decision = { kind: "renewalDecision", end: "2027-01-05", choice: null, offers: [], current: { premium: null, excess: null, limit: null }, due: null, note: "" }
        expect(renewalDecisionSchema.safeParse(decision).success).toBe(true)
        expect(renewalDecisionSchema.safeParse({ ...decision, offers: Array(4).fill(offer()) }).success).toBe(false)
        expect(renewalDecisionSchema.safeParse({ ...decision, end: "2027-02-31" }).success).toBe(false)
    })
    it("fills every sentence it promises, in both languages", () => {
        const holes = (v: unknown): string[] => typeof v === "string" ? [(v.match(/\{\w+\}/g) ?? []).sort().join()] : Object.values(v as object).flatMap(holes)
        expect(holes(decisionCopy.el)).toEqual(holes(decisionCopy.en))
    })
    it("reads nothing from a policy that says nothing", () => {
        expect(Object.values(policyFacts({ lineOfBusiness: "home", acordData: null }).events).every((f) => f!.state === "unstated")).toBe(true)
    })
})
