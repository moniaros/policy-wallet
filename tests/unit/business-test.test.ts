import { describe, expect, it } from "vitest"
import { headline, runBusinessTest, scenarioKey, scenarioSchema, type BookLine } from "@/lib/agent/business-test"

const line = (over: Partial<BookLine>): BookLine => ({ policyId: "p", clientId: "a", client: "Α", insurer: "Ι", line: "motor", premium: 100, rate: 0.1, daysLeft: 200, ...over })
const book = [line({ policyId: "1" }), line({ policyId: "2", clientId: "b", client: "Β", insurer: "Κ", premium: 300, daysLeft: 10 }), line({ policyId: "3", line: "home", premium: 600, rate: 0.02, daysLeft: null })]

describe("the advisor's own stress test", () => {
    it("takes an insurer's premiums away, less what moves to another", () => {
        expect(runBusinessTest(book, { type: "insurer", insurer: "Ι", keep: 25 })).toMatchObject({ premium: { before: 1000, lost: 525 }, commission: { before: 52, lost: (10 + 12) * 0.75 }, policies: 2 })
    })
    it("removes whole clients, the largest first", () => {
        const result = runBusinessTest(book, { type: "clients", count: 1 })
        expect(result.affected.map((c) => [c.clientId, c.premium])).toEqual([["a", 700]])
        expect(result.premium.lost).toBe(700)
    })
    it("never treats a policy with no recorded end as an expiring one", () => {
        expect(runBusinessTest(book, { type: "renewals", days: 90, lost: 50 })).toMatchObject({ policies: 1, premium: { lost: 150 } })
    })
    it("does not let a rate fall below zero", () => {
        expect(runBusinessTest(book, { type: "commission", line: "", points: 5 })).toMatchObject({ premium: { lost: 0 }, commission: { lost: 5 + 15 + 12 } })
    })
    it("shows no commission at all when the plan does not include it", () => {
        const result = runBusinessTest(book.map((l) => ({ ...l, rate: null })), { type: "insurer", insurer: "Ι", keep: 0 })
        expect(result.commission).toBeNull()
        expect(headline(result)).toEqual({ of: "premium", loss: 700 })
    })
    it("keeps one plan per event, whatever percentage is chosen, and refuses odd input", () => {
        expect(scenarioKey({ type: "insurer", insurer: "Ι", keep: 0 })).toBe(scenarioKey({ type: "insurer", insurer: "Ι", keep: 50 }))
        expect(scenarioSchema.safeParse({ type: "renewals", days: 45, lost: 10 }).success).toBe(false)
        expect(scenarioSchema.safeParse({ type: "insurer", insurer: "Ι", keep: 150 }).success).toBe(false)
    })
})
