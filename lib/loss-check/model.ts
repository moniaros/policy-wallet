import { DEFAULT_INPUT, isPeril, runLossTest, type Household, type LossInput, type LossResult } from "@/lib/risk/loss-test"
import { LOSS_EVENTS, type CoverFact, type FactDeductible, type LossEvent } from "@/lib/risk/policy-facts"

/**
 * The public loss test: the same sum the signed-in one does, from what a visitor
 * says their policy states instead of from a document we have read.
 *
 * «I don't know» and «it is covered, but I don't know up to how much» both reach
 * the calculation as silence, so they give a range and never a reassurance.
 */
export const COVER_ANSWERS = ["yes", "no", "unsure", "none"] as const
export type CoverAnswer = (typeof COVER_ANSWERS)[number]

export interface EventAnswers extends LossInput {
    cover?: CoverAnswer
    /** The most the policy pays; for a building, its sum insured. */
    limit?: number | null
    /** The person's own share as they typed it: «300» or «2%». */
    ownShare?: string
    perMonth?: number | null
    waitingDays?: number | null
}
export type LossAnswers = Partial<Record<LossEvent, EventAnswers>>

export const EMPTY_HOUSEHOLD: Household = { income: null, savings: null, mortgage: null, loans: null }

/** A death or a stop from work is worked out from household amounts; the rest from one typed amount. */
export const usesAmount = (event: LossEvent) => event !== "death" && event !== "workStop"
export const usesOwnShare = usesAmount

/** «300», «300 €», «2%», «2,5 %». Null when it holds no usable number. */
export function parseOwnShare(text: string | undefined, event: LossEvent): FactDeductible | null {
    const match = text?.trim().match(/^([\d.,\s]+)(%|€)?$/)
    if (!match) return null
    if (match[2] === "%") {
        const percent = Number(match[1].replace(/\s/g, "").replace(",", "."))
        if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return null
        // Building policies write it on the sum insured or on the loss. Nobody told
        // us which, so both readings are worked out.
        return { amount: null, percent, percentOf: isPeril(event) ? null : "loss", minimum: null, maximum: null }
    }
    const amount = Number(match[1].replace(/[.,]\d{1,2}\s*$/, "").replace(/\D/g, ""))
    return amount > 0 ? { amount, percent: null, percentOf: null, minimum: null, maximum: null } : null
}

/** One building, one rebuilding cost, whichever of its three events it was typed in. */
export function answersFor(event: LossEvent, answers: LossAnswers): EventAnswers {
    const own = answers[event] ?? {}
    if (own.amount !== undefined || !isPeril(event)) return own
    const shared = LOSS_EVENTS.filter(isPeril).map((peril) => answers[peril]?.amount).find((amount) => amount !== undefined)
    return shared === undefined ? own : { ...own, amount: shared }
}

export function checkLoss(event: LossEvent, household: Household, all: LossAnswers): LossResult {
    const answers = answersFor(event, all)
    const { cover, limit = null } = answers
    const known = cover === "yes" || cover === "unsure"
    const fact: CoverFact = {
        state: cover === "yes" ? "yes" : cover === "no" ? "no" : "unstated",
        cap: known && event !== "workStop" ? limit : null,
        unlimited: false,
        perMonth: known ? (answers.perMonth ?? null) : null,
        waitingDays: known ? (answers.waitingDays ?? null) : null,
        coinsurance: null,
        deductible: known && usesOwnShare(event) ? parseOwnShare(answers.ownShare, event) : null,
        note: null,
    }
    const policies = cover === undefined || cover === "none" ? [] : [{
        id: "visitor", title: "", family: "", rebuildCost: null, vehicleValue: null,
        insuredValue: isPeril(event) && known ? limit : null, events: { [event]: fact },
    }]
    return runLossTest(event, household, policies, answers)
}

/** What the person pays themselves, savings included: a loss their savings absorb is still theirs. */
export const ownPart = (result: LossResult) => ({ min: (result.loss ?? 0) - result.paid.max, max: (result.loss ?? 0) - result.paid.min })

/** What decides the answer now: the missing amount, the cover, its limit, or nothing. */
export function openQuestion(event: LossEvent, all: LossAnswers, result: LossResult): "cover" | "limit" | null {
    if (result.loss === null) return null
    const { cover, limit, perMonth } = answersFor(event, all)
    if (cover === undefined || cover === "unsure") return "cover"
    return cover === "yes" && !(event === "workStop" ? perMonth : limit) ? "limit" : null
}

/** Every event with a result, the one that could cost the person most first. */
export function testedEvents(household: Household, all: LossAnswers) {
    return LOSS_EVENTS.filter((event) => all[event]?.cover !== undefined)
        .map((event) => ({ event, result: checkLoss(event, household, all) }))
        .filter(({ result }) => result.loss !== null)
        .sort((a, b) => ownPart(b.result).max - ownPart(a.result).max)
}

/** The amounts in the shape the account keeps. What a policy states is left out: there, the documents say it. */
export function toFigures(household: Household, all: LossAnswers) {
    const inputs: Record<string, LossInput> = {}
    for (const event of LOSS_EVENTS) {
        const { amount, share, years, months } = answersFor(event, all)
        const kept = {
            ...(usesAmount(event) && amount ? { amount } : {}),
            ...(share ? { share } : {}), ...(years ? { years } : {}), ...(months ? { months } : {}),
        }
        if (Object.keys(kept).length > 0) inputs[event] = kept
    }
    return { ...household, inputs }
}

export const hasFigures = (figures: ReturnType<typeof toFigures>) =>
    Object.keys(figures.inputs).length > 0 || [figures.income, figures.savings, figures.mortgage, figures.loans].some((value) => value !== null)

export { DEFAULT_INPUT }
