import { describe, expect, it } from "vitest"
import { byClient, byRisk, needsLook, registerRow, registerTotals, riskState, type RegisterClient } from "@/lib/risk/register"
import type { RiskDecision } from "@/lib/risk/decisions"

const decision = (over: Partial<RiskDecision> = {}): RiskDecision => ({ kind: "riskDecision", choice: "reduce", who: "both", note: "", done: false, seen: "protection_gap", ...over })
const risk = (riskId: string, status = "protection_gap", priority = "high") => ({ riskId, status, priority }) as never
const row = (client: string, r: never, d: RiskDecision | null = null) => registerRow(client, r, d, "2026-12-26")
const client = (id: string, shared = true): RegisterClient => ({ id, name: id, phone: null, email: null, shared })

describe("the risk register", () => {
    it("keeps a missing fact apart from an open risk and from cover", () => {
        expect(riskState({ status: "needs_review", decision: null })).toBe("check")
        expect(riskState({ status: "already_covered", decision: null })).toBe("covered")
        expect(riskState({ status: "applicable", decision: null })).toBe("open")
        expect(riskState({ status: "needs_review", decision: { done: false } })).toBe("decided")
    })
    it("asks for a second look when the date passed or the risk changed, until it is done", () => {
        expect(needsLook(row("a", risk("x"), decision({ due: "2026-12-25" })))).toBe(true)
        expect(needsLook(row("a", risk("x"), decision({ due: "2026-12-26" })))).toBe(false)
        expect(needsLook(row("a", risk("x", "already_covered"), decision()))).toBe(true)
        expect(needsLook(row("a", risk("x", "already_covered"), decision({ due: "2020-01-01", done: true })))).toBe(false)
    })
    const rows = [
        row("a", risk("fire")), row("b", risk("fire", "applicable", "low")), row("c", risk("fire", "needs_review")),
        row("a", risk("pet", "opportunity", "low"), decision({ due: "2026-01-01", seen: "opportunity" })),
    ]
    it("counts «no active policy» only for risks that were found without one", () => {
        const [fire, pet] = byRisk(rows)
        expect(fire).toMatchObject({ id: "fire", open: 2, uninsured: 1, check: 1 })
        expect(pet).toMatchObject({ id: "pet", open: 0, decided: 1, look: 1 })
    })
    it("puts the client with a passed review first", () => expect(byClient(rows).map((g) => g.id)).toEqual(["a", "b", "c"]))
    it("does not count a client with nothing to decide as undecided", () => {
        expect(registerTotals({ clients: [client("a"), client("b"), client("c"), client("d", false)], rows }))
            .toEqual({ clients: 4, undecided: 2, noDecision: 1, overdue: 1, changed: 0, look: 1, notShared: 1 })
    })
})
