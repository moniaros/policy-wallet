import { describe, expect, it } from "vitest"
import { groupBenefits, statementKind } from "@/lib/wellness/benefit-groups"
import type { CheckupState } from "@/lib/wellness/checkup-benefit"
import { el } from "@/lib/i18n/translations/el"
import { en } from "@/lib/i18n/translations/en"

const row = (policyId: string, state: CheckupState, value: boolean | null = null) => ({ policyId, benefit: { state }, value })

describe("policies that share an outcome share the sentence", () => {
    it("says «not clear» once for four policies and keeps every policy", () => {
        const rows = groupBenefits([
            row("a", "needs_confirmation", false),
            row("b", "needs_confirmation", false),
            row("c", "expired"),
            row("d", "needs_confirmation", false),
            row("e", "needs_confirmation", false),
        ])
        expect(rows.map((r) => [r.kind, r.items.map((i) => i.policyId)])).toEqual([
            ["unverifiedFalse", ["a", "b", "d", "e"]],
            ["expired", ["c"]],
        ])
    })

    it("never merges a benefit that has its own evidence and next steps", () => {
        const rows = groupBenefits([row("a", "confirmed_by_document", true), row("b", "confirmed_by_document", true), row("c", "needs_confirmation", true)])
        expect(rows).toHaveLength(3)
        expect(rows.every((r) => r.kind === null)).toBe(true)
    })

    it("has a plural sentence for every kind, in both languages, with no name slot left in it", () => {
        const states: Array<[CheckupState, boolean | null]> = [["needs_confirmation", false], ["stated_not_included", null], ["not_recorded", null], ["expired", null]]
        for (const [state, value] of states) {
            const kind = statementKind({ state }, value)!
            for (const copy of [el, en]) {
                expect(copy.wellness.benefit[`${kind}Many`]).toBeTruthy()
                expect(copy.wellness.benefit[`${kind}Many`]).not.toContain("{")
            }
        }
    })
})
