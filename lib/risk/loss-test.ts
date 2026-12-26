import type { CoverFact, LossEvent, Peril, PolicyFacts } from "./policy-facts"

/**
 * What one bad event would cost, what the policies state they pay, and what is
 * left for the household.
 *
 * Every euro comes from the person, their profile or a policy document. There is
 * no market average and no probability here: the app has no source for either.
 * Where a document is silent the answer is a RANGE, from «it pays nothing» to «it
 * pays up to its limit», so an unread clause can never look like money in hand.
 *
 * Pure, and the same on the server (the printed report) and in the browser.
 */

export interface LossPolicy extends PolicyFacts {
    id: string
    title: string
}

export interface Household {
    /** Per year. Null: not known. */
    income: number | null
    savings: number | null
    mortgage: number | null
    loans: number | null
}

/** What the person sets on the page. Amounts in euros. */
export interface LossInput {
    /** The building's rebuilding cost, the car's value, the bill, the claim, or a business's monthly costs. */
    amount?: number | null
    /** Part of the building that is damaged, 1 to 100. */
    share?: number
    years?: number
    months?: number
}

export const DEFAULT_INPUT = { share: 100, years: 5, months: 6 } as const

export type LossNote =
    | "notCovered" | "unstated" | "amountMissing" | "underinsured" | "deductibleUnclear" | "deductible"
    | "accidentOnly" | "contentsOnly" | "otherCurrency" | "waiting" | "coinsurance"

export interface PolicyPayment { id: string; title: string; state: CoverFact["state"]; min: number; max: number; notes: LossNote[] }

export interface LossResult {
    event: LossEvent
    /** Null while a figure the sum needs is missing; nothing else is meaningful then. */
    loss: number | null
    needs: ("amount" | "income" | "incomeOrDebt")[]
    parts: { key: "building" | "vehicle" | "income" | "debt" | "bill" | "costs"; amount: number }[]
    payments: PolicyPayment[]
    paid: { min: number; max: number }
    savingsKnown: boolean
    /** Savings used in the worst reading, and what is still missing after them. */
    savings: number
    left: { min: number; max: number }
}

export const isPeril = (event: LossEvent): event is Peril => event === "earthquake" || event === "flood" || event === "fire"
const euros = (value: number) => Math.max(0, Math.round(value))
const known = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0

/** Policies that say something about this event. A lapsed policy never reaches this list. */
export function policiesFor(event: LossEvent, policies: readonly LossPolicy[]) {
    return policies.filter((p) => p.events[event])
}

function deduct(fact: CoverFact, payable: number, damage: number, sum: number | null): { low: number; high: number; unclear: boolean } {
    const d = fact.deductible
    if (!d) return { low: payable, high: payable, unclear: false }
    const bound = (cut: number) => Math.min(d.maximum ?? Infinity, Math.max(d.minimum ?? 0, cut))
    if (d.percent !== null) {
        const ofLoss = bound((damage * d.percent) / 100)
        const ofSum = sum === null ? null : bound((sum * d.percent) / 100)
        const cuts = d.percentOf === "loss" ? [ofLoss] : d.percentOf === "sum" && ofSum !== null ? [ofSum] : [ofLoss, ofSum ?? ofLoss]
        return { low: payable - Math.max(...cuts), high: payable - Math.min(...cuts), unclear: d.percentOf === null || (d.percentOf === "sum" && ofSum === null) }
    }
    const cut = d.amount ?? 0
    return { low: payable - cut, high: payable - cut, unclear: false }
}

function pay(event: LossEvent, policy: LossPolicy, loss: number, input: Required<Pick<LossInput, "months">> & { fullValue: number | null }): PolicyPayment {
    const fact = policy.events[event]!
    const notes: LossNote[] = fact.note ? [fact.note] : []
    const done = (min: number, max: number): PolicyPayment => ({
        id: policy.id, title: policy.title, state: fact.state, min: euros(Math.min(min, loss)), max: euros(Math.min(max, loss)), notes,
    })
    if (fact.note === "contentsOnly") return done(0, 0)
    if (fact.state === "no") { notes.push("notCovered"); return done(0, 0) }

    let cap = fact.unlimited ? Infinity : fact.cap
    if (event === "workStop") {
        const paidMonths = Math.max(0, input.months - (fact.waitingDays ?? 0) / 30)
        cap = fact.perMonth === null ? null : fact.perMonth * paidMonths
        if (fact.waitingDays) notes.push("waiting")
    }
    if (cap === null && fact.note !== "otherCurrency") notes.push("amountMissing")

    let high = Math.min(loss, cap ?? Infinity)
    let low = high
    // Law 2496/1997, article 17: a building insured for less than it is worth is
    // paid in proportion, unless the policy says otherwise. Both readings stand.
    if (isPeril(event) && policy.insuredValue !== null && input.fullValue !== null && policy.insuredValue < input.fullValue) {
        low = Math.min(low, (loss * policy.insuredValue) / input.fullValue)
        notes.push("underinsured")
    }
    const highCut = deduct(fact, high, loss, policy.insuredValue ?? fact.cap)
    const lowCut = deduct(fact, low, loss, policy.insuredValue ?? fact.cap)
    if (fact.deductible) notes.push(highCut.unclear ? "deductibleUnclear" : "deductible")
    high = highCut.high
    low = lowCut.low
    if (fact.coinsurance) {
        high *= 1 - Math.min(100, fact.coinsurance) / 100
        low *= 1 - Math.min(100, fact.coinsurance) / 100
        notes.push("coinsurance")
    }
    if (fact.state === "unstated") { if (!fact.note) notes.push("unstated"); low = 0 }
    if (cap === null) low = 0
    return done(low, high)
}

export function runLossTest(event: LossEvent, household: Household, policies: readonly LossPolicy[], input: LossInput = {}): LossResult {
    const months = input.months ?? DEFAULT_INPUT.months
    const years = input.years ?? DEFAULT_INPUT.years
    const share = Math.min(100, Math.max(1, input.share ?? DEFAULT_INPUT.share))
    const amount = known(input.amount) && input.amount > 0 ? input.amount : null
    const parts: LossResult["parts"] = []
    const needs: LossResult["needs"] = []

    if (event === "death") {
        if (household.income) parts.push({ key: "income", amount: household.income * years })
        const debt = (household.mortgage ?? 0) + (household.loans ?? 0)
        if (debt > 0) parts.push({ key: "debt", amount: debt })
        if (parts.length === 0) needs.push("incomeOrDebt")
    } else if (event === "workStop") {
        if (household.income) parts.push({ key: "income", amount: (household.income / 12) * months })
        else needs.push("income")
    } else if (amount === null) {
        needs.push("amount")
    } else {
        parts.push({
            key: isPeril(event) ? "building" : event === "car" ? "vehicle" : event === "business" ? "costs" : "bill",
            amount: isPeril(event) ? (amount * share) / 100 : event === "business" ? amount * months : amount,
        })
    }

    const applicable = policiesFor(event, policies)
    if (needs.length > 0) {
        return {
            event, loss: null, needs, parts: [], paid: { min: 0, max: 0 }, savings: 0, savingsKnown: known(household.savings), left: { min: 0, max: 0 },
            payments: applicable.map((p) => ({ id: p.id, title: p.title, state: p.events[event]!.state, min: 0, max: 0, notes: [] })),
        }
    }

    const loss = euros(parts.reduce((sum, p) => sum + p.amount, 0))
    const payments = applicable.map((p) => pay(event, p, loss, { months, fullValue: isPeril(event) ? amount : null }))
    const paid = {
        min: Math.min(loss, payments.reduce((sum, p) => sum + p.min, 0)),
        max: Math.min(loss, payments.reduce((sum, p) => sum + p.max, 0)),
    }
    const savings = known(household.savings) ? household.savings : 0
    return {
        event, loss, needs, parts: parts.map((p) => ({ ...p, amount: euros(p.amount) })), payments, paid,
        savingsKnown: known(household.savings),
        savings: euros(Math.min(savings, loss - paid.min)),
        left: { min: euros(loss - paid.max - savings), max: euros(loss - paid.min - savings) },
    }
}
