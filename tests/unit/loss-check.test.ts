// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { lossBandCopy } from "@/lib/i18n/loss-band"
import { lossCheckCopy } from "@/lib/i18n/loss-check"
import { EMPTY_HOUSEHOLD, checkLoss, hasFigures, openQuestion, ownPart, parseOwnShare, testedEvents, toFigures, type LossAnswers } from "@/lib/loss-check/model"
import { clearLossFigures, keepLossFigures, readLossFigures } from "@/lib/loss-check/storage"
import { figuresSchema } from "@/lib/risk/decisions"
import { LOSS_EVENTS } from "@/lib/risk/policy-facts"
import { lookAgainFile } from "@/lib/wallet/review-tools"

const run = (answers: LossAnswers, household = EMPTY_HOUSEHOLD) => checkLoss(Object.keys(answers)[0] as "car", household, answers)

describe("the public loss test", () => {
    it("asks for the missing amount instead of guessing one", () => {
        for (const event of LOSS_EVENTS) expect(checkLoss(event, EMPTY_HOUSEHOLD, { [event]: { cover: "none" } }).loss, event).toBeNull()
    })

    it("«I don't know» gives the whole range, never a reassurance", () => {
        const result = run({ car: { amount: 12_000, cover: "unsure" } })
        expect(result.left).toEqual({ min: 0, max: 12_000 })
        expect(openQuestion("car", { car: { amount: 12_000, cover: "unsure" } }, result)).toBe("cover")
    })

    it("covered without a known limit is still open, and names the limit", () => {
        const answers: LossAnswers = { hospital: { amount: 9_000, cover: "yes" } }
        const result = run(answers)
        expect(result.left).toEqual({ min: 0, max: 9_000 })
        expect(openQuestion("hospital", answers, result)).toBe("limit")
    })

    it("a known limit and own share settle it", () => {
        const answers: LossAnswers = { hospital: { amount: 9_000, cover: "yes", limit: 100_000, ownShare: "1.500 €" } }
        const result = run(answers, { ...EMPTY_HOUSEHOLD, savings: 500 })
        expect(result.left).toEqual({ min: 1_000, max: 1_000 })
        expect(openQuestion("hospital", answers, result)).toBeNull()
    })

    it("a loss that savings absorb is still the person's own", () => {
        const result = run({ hospital: { amount: 9_000, cover: "none" } }, { ...EMPTY_HOUSEHOLD, savings: 12_000 })
        expect(result.left.max).toBe(0)
        expect(ownPart(result)).toEqual({ min: 9_000, max: 9_000 })
    })

    it("what the policy pays is ignored once someone says it is not covered or there is no policy", () => {
        for (const cover of ["no", "none"] as const) expect(run({ car: { amount: 5_000, cover, limit: 5_000 } }).left).toEqual({ min: 5_000, max: 5_000 })
    })

    it("a building insured for half its rebuilding cost may be paid half", () => {
        const result = run({ earthquake: { amount: 200_000, share: 50, cover: "yes", limit: 100_000 } })
        expect(result.paid).toEqual({ min: 50_000, max: 100_000 })
        expect(result.payments[0].notes).toContain("underinsured")
    })

    it("lost income counts the months the policy pays after the waiting days", () => {
        const result = run({ workStop: { cover: "yes", perMonth: 800, waitingDays: 30, months: 6 } }, { ...EMPTY_HOUSEHOLD, income: 24_000 })
        expect(result.loss).toBe(12_000)
        expect(result.paid).toEqual({ min: 4_000, max: 4_000 })
    })

    it("reads an own share as euros or percent, and nothing else", () => {
        expect(parseOwnShare("2,5 %", "earthquake")).toMatchObject({ percent: 2.5, percentOf: null })
        expect(parseOwnShare("10%", "hospital")).toMatchObject({ percent: 10, percentOf: "loss" })
        expect(parseOwnShare("1.250,50", "car")).toMatchObject({ amount: 1250 })
        for (const text of ["", undefined, "0", "150%", "δεν ξέρω", "2% του κεφαλαίου"]) expect(parseOwnShare(text, "car"), String(text)).toBeNull()
    })

    it("puts the largest possible remainder first, and shares one rebuilding cost", () => {
        const answers: LossAnswers = { car: { amount: 8_000, cover: "none" }, earthquake: { amount: 150_000, cover: "no" }, flood: { cover: "unsure" } }
        expect(testedEvents(EMPTY_HOUSEHOLD, answers).map((t) => [t.event, t.result.left.max])).toEqual([["earthquake", 150_000], ["flood", 150_000], ["car", 8_000]])
    })

    it("hands the account only amounts it accepts, and nothing said about the policy", () => {
        const figures = toFigures({ ...EMPTY_HOUSEHOLD, income: 20_000 }, { car: { amount: 8_000, cover: "yes", limit: 7_000, ownShare: "300" }, workStop: { months: 12, perMonth: 900 } })
        expect(figuresSchema.omit({ kind: true }).parse(figures)).toEqual(figures)
        expect(figures.inputs.car).toEqual({ amount: 8_000 })
        expect(figures.inputs.workStop).toEqual({ months: 12 })
        expect(hasFigures(toFigures(EMPTY_HOUSEHOLD, { car: { cover: "none" } }))).toBe(false)
    })
})

describe("keeping the amounts for sign-up", () => {
    const figures = toFigures({ ...EMPTY_HOUSEHOLD, savings: 4_000 }, {})
    beforeEach(() => window.localStorage.clear())
    afterEach(() => window.localStorage.clear())

    it("lasts a week and then removes itself", () => {
        keepLossFigures(figures, 0)
        expect(readLossFigures(6 * 86_400_000)).toEqual(figures)
        expect(readLossFigures(8 * 86_400_000)).toBeNull()
        expect(window.localStorage.length).toBe(0)
    })
    it("is gone once cleared, and survives a broken value", () => {
        keepLossFigures(figures)
        clearLossFigures()
        expect(readLossFigures()).toBeNull()
        window.localStorage.setItem("pw_loss_check_v1", "{")
        expect(readLossFigures()).toBeNull()
    })
    it("is written only by the account buttons, and the page stays out of error recordings", () => {
        const source = readFileSync("components/loss-check/LossCheck.tsx", "utf8")
        expect(source.match(/keepLossFigures\(/g)).toHaveLength(1)
        expect(source.match(/onClick=\{keep\}/g)).toHaveLength(2)
        expect(source.match(/data-sentry-block=""/g)).toHaveLength(2)
        expect(source.match(/trackLandingEvent\([^)]*\)/g)).toEqual(['trackLandingEvent("loss_check_finished", { locale })'])
    })
})

describe("the words", () => {
    it("every event has a name, three questions and at least three decisions in both languages", () => {
        for (const locale of ["el", "en"] as const) for (const event of LOSS_EVENTS) {
            const text = lossCheckCopy[locale].events[event]
            expect(lossBandCopy[locale].names[event]).toBeTruthy()
            expect(new Set(text.ask).size).toBe(3)
            expect(Object.keys(text.steps).length).toBeGreaterThanOrEqual(3)
        }
    })
    it("the calendar reminder names no event and no amount", () => {
        const copy = lossCheckCopy.el.decide
        const file = lookAgainFile(30, copy.calendarTitle, copy.calendarText, "/loss-test", new Date(2026, 11, 26, 10))
        expect(file).toContain("DTSTART:20270125T090000")
        expect(file).toContain("/loss-test")
        for (const name of Object.values(lossBandCopy.el.names)) expect(file).not.toContain(name)
        expect(file).not.toContain("€")
    })
})
