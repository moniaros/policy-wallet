import { describe, expect, it, vi } from "vitest"
import { INSURANCE_BRANCHES } from "@/lib/insurance/taxonomy"
import { resolvePreventionPolicy } from "@/lib/prevention/benefits"
import { actionsForPolicy } from "@/lib/prevention/catalogue"
import { preventionPlan } from "@/lib/prevention/plan"
import { currentUploads } from "@/lib/prevention/service"
import { sanitizeExtractionSources } from "@/lib/services/ai/extraction-citations"
import { agenda } from "@/lib/review/agenda"
import { benefitWindow, itemDeadline } from "@/lib/prevention/reminder-dates"

vi.mock("@/lib/db", () => ({ db: {} }))

const now = new Date("2026-07-14T09:00:00Z")
const today = "2026-07-14"
const date = "2026-08-01"
const text = "Keep the inspection certificate by " + date
const base = {
    id: "p", insurerName: "Example Insurance", policyNumber: "XYZ", status: "active",
    lineOfBusiness: "home", startDate: "2026-02-01", endDate: "2027-01-31",
    documents: [{ id: "doc", documentKind: "policy_schedule", documentHash: "fixture" }],
    acordData: {
        conditions: [{ kind: "maintenance", text, dueBy: date }],
        extraction: { documentId: "doc", sources: {
            "acordData.conditions.0": { snippet: text, page: 2, verified: true },
        } },
    },
}
function read(row = base) { return resolvePreventionPolicy(row, now) }
const policy = read()
const item = actionsForPolicy(policy)[0]
const progress = {
    itemKey: item.id, sourceVersion: item.sourceVersion, status: "planned",
    remindAt: "2026-07-20", plannedFor: "2026-07-23", helpful: null, barrier: null,
}
describe("personal prevention across the insurance catalogue", () => {
    it.each(INSURANCE_BRANCHES.map(b => b.id))("keeps the source and next step for %s", lineOfBusiness => {
        const p = read({ ...base, lineOfBusiness })
        const actions = actionsForPolicy(p)
        expect(actions.filter(a => a.origin === "condition")).toHaveLength(1)
        expect(actions.some(a => a.id.endsWith(":prepare"))).toBe(true)
        for (const a of actions) {
            expect(a.policyId).toBe(p.id)
            expect(a.title.en && a.title.el && a.description.en && a.description.el).toBeTruthy()
            if (!a.origin) expect(a.dueOn).toBeUndefined()
            if (a.origin !== "condition") expect(a.reason?.en && a.reason.el).toBeTruthy()
        }
        expect(p.items).toHaveLength(0)
    })
    it("keeps an evidence-backed date across planning, completion and reopening", () => {
        expect(item).toMatchObject({ origin: "condition", dueOn: date, state: "documented" })
        const plan = (status: string) => preventionPlan([item, item], [policy], [{ ...progress, status }], [], today).plan
        expect(plan("planned")).toHaveLength(1)
        expect(plan("planned")[0].date).toBe(progress.remindAt)
        expect(plan("done")).toHaveLength(0)
        expect(plan("dismissed")).toHaveLength(0)
        const reopened = preventionPlan([item], [policy], [], [], today).plan
        expect(reopened[0].date).toBe(date)
        expect(agenda({ active: [], records: [], plan: reopened, today, permission: { paid: false, family: false, monitor: false, advice: false } }, "en").next?.href).toBe("/wellness#" + item.id)
        expect(benefitWindow({ min: today, max: "2027-02-01" }, itemDeadline(policy.expires, date)).max).toBe(date)
        expect(preventionPlan([item], [policy], [], [], "2026-08-02").plan).toEqual([])
    })
    it("never upgrades an unlocated, mismatched or unlinked clause to a deadline", () => {
        for (const snippet of ["", "Some other condition", "Never " + text]) {
            const p = read({ ...base, acordData: { ...base.acordData, extraction: { documentId: "doc", sources: {
                "acordData.conditions.0": { verified: true, snippet, page: 1 },
            } } } })
            expect(p.requirements?.[0].dueOn).toBeUndefined()
            expect(p.requirements?.[0].state).toBe("clarify")
        }
        expect(actionsForPolicy(read({ ...base, documents: [] }))).toEqual([])
        expect(actionsForPolicy(read({ ...base, endDate: "2026-06-01" }))).toEqual([])
        expect(actionsForPolicy(read({ ...base, startDate: "2026-11-01" }))).toEqual([])
    })
    it("keeps beneficiaries separate, treats optical benefits as sensitive and retains procedure citations", () => {
        const citation = { page: 3, snippet: "Call first" }
        const sources = sanitizeExtractionSources({
            "acordData.conditions.0": citation, "acordData.perksAndBenefits.0.terms.procedure": citation,
            "acordData.conditions.-1": citation, "acordData.conditions.0.admin": citation,
        })
        expect(Object.keys(sources!)).toHaveLength(2)
        const p = resolvePreventionPolicy({ ...base, acordData: { extraction: { sources },
            perksAndBenefits: ["child", "adult"].map(beneficiaries => ({
                name: { en: "Optical discount" }, terms: { procedure: "Call first", beneficiaries },
            })),
        } }, now)
        expect(p.items).toHaveLength(2)
        expect(p.items.every(i => i.healthRelated)).toBe(true)
        expect(p.items[0].terms.find(t => t.key === "procedure")?.source?.page).toBe(3)
    })
    it("reconciles repeated uploads, preserving other insurers and separate policies", () => {
        const rows = [base, { ...base, id: "newer", endDate: "2027-05-01" },
            { ...base, id: "other", insurerName: "Second insurer" }, { ...base, id: "no-number", policyNumber: "" }]
        for (const input of [rows, [...rows].reverse()])
            expect(currentUploads(input, now).map(p => p.id).sort()).toEqual(["newer", "no-number", "other"])
    })
})
