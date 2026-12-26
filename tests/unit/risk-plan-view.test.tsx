import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/(protected)/protection/risk-actions", () => ({ saveRiskDecision: vi.fn(async () => ({ success: true })), clearRiskDecision: vi.fn(), saveLossFigures: vi.fn(async () => ({ success: true })) }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { el } = await import("@/lib/i18n/translations/el")
    return { useLanguage: () => ({ language: "el", t: el }) }
})
import { saveRiskDecision } from "@/app/(protected)/protection/risk-actions"
import { LossTest } from "@/components/risk/LossTest"
import { RiskPlan, planGroups } from "@/components/risk/RiskPlan"
import { RiskReport } from "@/components/risk/RiskReport"
import { policyFacts } from "@/lib/risk/policy-facts"
import type { PlanRisk, RiskWorkspace } from "@/lib/risk/workspace"

const risk = (over: Partial<PlanRisk>): PlanRisk => ({ id: "home_building_damage", name: "Ζημιά στο κτίριο", status: "protection_gap", priority: "critical", explanation: "Ε", why: "Γ", impact: "Κ", options: [{ kind: "reduce", label: "Μέτρο", detail: "Λ" }], caveats: [], missing: [], coveredBy: [], decision: null, ...over })
const decided = { choice: "reduce", who: "client", due: "2026-01-01", note: "", done: false, seen: "protection_gap", savedAt: "2025-01-01T00:00:00Z" } as const
const workspace = (over: Partial<RiskWorkspace> = {}): RiskWorkspace => ({
    subjectId: "c", risks: [risk({})], notApplicable: 0, household: { income: 24000, savings: null, mortgage: null, loans: null }, profileShared: true,
    owns: { home: true, car: null, business: null }, policies: [], lapsed: 0, figures: null, ...over,
})

describe("the risk plan", () => {
    it("states a missing policy neutrally, with the severity caveat and never in the red of a finding", () => {
        const { container } = render(<RiskPlan workspace={workspace()} today="2026-12-26" />)
        expect(screen.getByText("Δεν βρέθηκε ενεργό ασφαλιστήριο")).toBeTruthy()
        expect(container.innerHTML).not.toMatch(/danger|red-|rose-/)
        expect(container.textContent).toContain("Με απόφαση: 0 από 1")
    })
    it("points out an overdue review and a situation that changed", () => {
        render(<RiskPlan workspace={workspace({ risks: [risk({ status: "already_covered", decision: decided })] })} today="2026-12-26" />)
        expect(screen.getByText("Πέρασε ο επανέλεγχος")).toBeTruthy()
        expect(screen.getByText("Άλλαξε από την απόφαση")).toBeTruthy()
    })
    it("keeps missing facts and existing policies out of what waits for a decision", () => {
        const groups = planGroups([risk({}), risk({ id: "b", status: "needs_review" }), risk({ id: "c", status: "already_covered" }), risk({ id: "d", decision: { ...decided, done: true } })])
        expect([groups.open, groups.check, groups.covered, groups.finished, groups.decided].map((g) => g.length)).toEqual([1, 1, 1, 1, 0])
    })
    it("saves the choice with the status it was made on", async () => {
        render(<RiskPlan workspace={workspace()} today="2026-12-26" customerId="c" />)
        fireEvent.click(screen.getByRole("button", { name: "Απόφαση: Ζημιά στο κτίριο" }))
        fireEvent.click(screen.getByRole("radio", { name: /Μείωση/ }))
        fireEvent.click(screen.getByRole("button", { name: "Αποθήκευση" }))
        await vi.waitFor(() => expect(saveRiskDecision).toHaveBeenCalledWith({ customerId: "c", riskId: "home_building_damage", decision: { choice: "reduce", who: "advisor", due: undefined, note: "", done: false, seen: "protection_gap" } }))
    })
})

describe("the loss test page", () => {
    it("asks for an amount, then shows a range and says why when the policy is silent", () => {
        const policies = [{ id: "p", title: "Σπίτι", ...policyFacts({ lineOfBusiness: "home", acordData: { property: { insuredValue: 100000 } } }) }]
        const { container } = render(<LossTest workspace={workspace({ policies })} policyHref="/wallet/" />)
        fireEvent.click(screen.getByRole("button", { name: /Σεισμός/ }))
        expect(container.textContent).toContain("Γράψτε ένα ποσό")
        fireEvent.change(screen.getByLabelText("Κόστος ανακατασκευής"), { target: { value: "100.000" } })
        expect(container.textContent).toMatch(/0\s€ έως 100\.000\s€/)
        expect(container.textContent).toContain("Δεν βρήκαμε αν το καλύπτει")
        expect(container.textContent).toContain("Οι αποταμιεύσεις δεν έχουν συμπληρωθεί")
    })
})

it("prints unknown facts as unknown, never as zero", () => {
    const { container } = render(<RiskReport workspace={workspace()} name="Χ" brand={null} prepared="2026-12-26T00:00:00Z" backHref="/" forAdvisor={false} />)
    expect(container.textContent).toContain("Αποταμιεύσειςάγνωστο")
    expect(container.textContent).toContain("Αδυναμία εργασίας")
})
