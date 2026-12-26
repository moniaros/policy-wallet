import { describe, expect, it } from "vitest"
import { parseEuros } from "@/lib/risk/amount"
import { runLossTest, type Household, type LossPolicy } from "@/lib/risk/loss-test"
import { amountOf, concerns, lossSubject, testSubject } from "@/lib/risk/loss-view"
import { policyFacts } from "@/lib/risk/policy-facts"

const home: Household = { income: 24_000, savings: 10_000, mortgage: 60_000, loans: 5_000 }
const policy = (lineOfBusiness: string, acordData: unknown, id = "p1"): LossPolicy => ({ id, title: id, ...policyFacts({ lineOfBusiness, acordData }) })

describe("what a policy states", () => {
    it("keeps silence apart from a refusal", () => {
        const silent = policyFacts({ lineOfBusiness: "home", acordData: { property: { insuredValue: 100_000, fireCoverageIncluded: true, floodCoverageIncluded: false } } })
        expect(silent.events.fire?.state).toBe("yes")
        expect(silent.events.flood?.state).toBe("no")
        expect(silent.events.earthquake?.state).toBe("unstated")
        expect(policyFacts({ lineOfBusiness: "home", acordData: null }).events.fire?.state).toBe("unstated")
    })
    it("reads Greek cover names, and an option that was not taken as a refusal", () => {
        const facts = policyFacts({ lineOfBusiness: "home", acordData: { coverages: [{ name: "Σεισμός", status: "optional_not_taken" }, { name: "ΠΛΗΜΜΥΡΑ", status: "included" }] } })
        expect(facts.events.earthquake?.state).toBe("no")
        expect(facts.events.flood?.state).toBe("yes")
    })
    it("does not take «except earthquake» for earthquake cover, nor pick a side when two entries disagree", () => {
        const except = policyFacts({ lineOfBusiness: "home", acordData: { coverages: [{ name: "Φυσικά φαινόμενα εκτός σεισμού" }] } })
        expect(except.events.earthquake?.state).toBe("unstated")
        const split = policyFacts({ lineOfBusiness: "home", acordData: { property: { floodCoverageIncluded: true }, coverages: [{ name: "Πλημμύρα", status: "excluded" }] } })
        expect(split.events.flood?.state).toBe("unstated")
    })
    it("does not count amounts in another currency as euros", () => {
        const facts = policyFacts({ lineOfBusiness: "life", acordData: { policy: { currency: "USD" }, lifeAndInvestment: { deathBenefit: 100_000 } } })
        expect(facts.events.death).toMatchObject({ cap: null, note: "otherCurrency" })
    })
    it("never throws on odd stored data", () => {
        for (const acordData of [undefined, "x", 3, [], { coverages: "no" }, { coverages: [null, { name: 4 }] }, { property: null }])
            expect(() => policyFacts({ lineOfBusiness: "home", acordData })).not.toThrow()
    })
})

describe("the loss test", () => {
    const covered = { property: { insuredValue: 150_000, earthquakeCoverageIncluded: true } }
    it("subtracts what the policy states and the savings, and nothing else", () => {
        const r = runLossTest("earthquake", home, [policy("home", covered)], { amount: 150_000, share: 50 })
        expect(r).toMatchObject({ loss: 75_000, paid: { min: 75_000, max: 75_000 }, left: { min: 0, max: 0 } })
    })
    it("gives a range, starting at nothing, when the document is silent", () => {
        const r = runLossTest("flood", home, [policy("home", covered)], { amount: 150_000 })
        expect(r.paid).toEqual({ min: 0, max: 150_000 })
        expect(r.left).toEqual({ min: 0, max: 140_000 })
        expect(r.payments[0].notes).toContain("unstated")
    })
    it("applies the proportional rule to an underinsured building as the worst reading", () => {
        const r = runLossTest("earthquake", home, [policy("home", covered)], { amount: 300_000, share: 50 })
        expect(r.paid).toEqual({ min: 75_000, max: 150_000 })
        expect(r.payments[0].notes).toContain("underinsured")
    })
    it("reads a percentage deductible both ways when its basis is not stated", () => {
        const quake = (percentOf?: string) => policy("home", { property: { insuredValue: 100_000 }, coverages: [{ name: "Σεισμός", status: "included", deductibles: [{ basis: "per_event", percent: 2, percentOf }] }] })
        const input = { amount: 100_000, share: 50 }
        expect(runLossTest("earthquake", home, [quake()], input).paid).toEqual({ min: 48_000, max: 49_000 })
        expect(runLossTest("earthquake", home, [quake("ασφαλιζόμενο κεφάλαιο")], input).paid).toEqual({ min: 48_000, max: 48_000 })
        expect(runLossTest("earthquake", home, [quake("της ζημιάς")], input).paid).toEqual({ min: 49_000, max: 49_000 })
    })
    it("pays nothing where the policy rules it out or insures only the contents", () => {
        const no = policy("home", { property: { insuredValue: 90_000, floodCoverageIncluded: false } })
        const contents = policy("renters", { property: { insuredValue: 20_000, floodCoverageIncluded: true } })
        expect(runLossTest("flood", home, [no], { amount: 50_000 }).paid.max).toBe(0)
        expect(runLossTest("flood", home, [contents], { amount: 50_000 }).paid.max).toBe(0)
    })
    it("adds debts to the income a death takes away, and does not count accident cover as certain", () => {
        const r = runLossTest("death", home, [policy("life", { lifeAndInvestment: { deathBenefit: 50_000 } }), policy("personal_accident", { policy: { sumInsured: 30_000 } }, "p2")], { years: 3 })
        expect(r.loss).toBe(24_000 * 3 + 65_000)
        expect(r.paid).toEqual({ min: 50_000, max: 80_000 })
    })
    it("pays a monthly benefit only after the waiting days", () => {
        const p = policy("income_protection", { coverages: [{ name: "Απώλεια εισοδήματος", limits: [{ basis: "monthly", amount: 1_000 }], waitingPeriodDays: 30 }] })
        expect(runLossTest("workStop", home, [p], { months: 6 }).paid).toEqual({ min: 5_000, max: 5_000 })
    })
    it("asks for what is missing instead of printing a zero", () => {
        expect(runLossTest("workStop", { ...home, income: null }, []).needs).toEqual(["income"])
        expect(runLossTest("hospital", home, []).loss).toBeNull()
        expect(runLossTest("death", { income: null, savings: null, mortgage: null, loans: null }, []).loss).toBeNull()
    })
    it("never pays more than the loss, or leaves less than nothing", () => {
        const p = policy("health", { health: { annualLimit: 1_000_000, deductiblePerClaim: 1_500 } })
        expect(runLossTest("hospital", home, [p], { amount: 12_000 })).toMatchObject({ paid: { min: 10_500, max: 10_500 }, savings: 1_500, left: { min: 0, max: 0 } })
        expect(runLossTest("hospital", home, [p], { amount: 1_000 }).paid.max).toBe(0)
    })
    it("says so when savings are unknown", () => expect(runLossTest("hospital", { ...home, savings: null }, [], { amount: 500 })).toMatchObject({ savingsKnown: false, left: { max: 500 } }))
})

describe("one card of the page", () => {
    const a = policy("home", { property: { estimatedRebuildCost: 200_000, insuredValue: 100_000 } }, "a")
    const b = policy("home", { property: { insuredValue: 80_000 } }, "b")
    it("tests one building at a time and never offers the sum insured as the rebuilding cost", () => {
        expect(amountOf(lossSubject("fire", [a, b]), {})).toEqual({ amount: 200_000, fromPolicy: true })
        expect(amountOf(lossSubject("fire", [a, b], "b"), {})).toEqual({ amount: null, fromPolicy: false })
        expect(testSubject(lossSubject("fire", [a, b], "b"), home, { "earthquake:b": { amount: 90_000 } }).loss).toBe(90_000)
    })
    it("keeps an unanswered profile in view and folds away what does not apply", () => {
        const owns = { home: null, car: false, business: null }
        expect(concerns("earthquake", { owns, policies: [] })).toBe(true)
        expect(concerns("car", { owns, policies: [] })).toBe(false)
        expect(concerns("earthquake", { owns: { ...owns, home: false }, policies: [a] })).toBe(true)
    })
})

it("reads money the way people type it", () => {
    expect(["180.000", "180,000", "1.250,50 €", "€ 90000", "12.5", "", "abc"].map(parseEuros)).toEqual([180000, 180000, 1250, 90000, 12, null, null])
})
