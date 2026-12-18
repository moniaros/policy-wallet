import { describe, expect, it } from "vitest"
import { resolvePreventionPolicy } from "@/lib/prevention/benefits"
import { actionsForPolicy } from "@/lib/prevention/catalogue"
import { preventionPlan } from "@/lib/prevention/plan"
import type { BenefitUseView, ProgressView } from "@/lib/prevention/types"

const now = new Date("2026-07-01T10:00:00Z")
const input = { id: "p", status: "active", lineOfBusiness: "motor", startDate: "2026-03-01", endDate: "2027-02-28",
    acordData: { perksAndBenefits: [{ name: { en: "Dental discount" } }, { name: { en: "Roadside support" } }],
        health: { annualCheckupIncluded: true } } }
const policy = resolvePreventionPolicy(input, now)
const [dental, roadside, checkup] = policy.items
const actions = actionsForPolicy(policy)
const record: BenefitUseView = { itemKey: dental.id, periodKey: dental.logPeriod!.key, sourceVersion: dental.sourceVersion, status: "used", usedOn: "2026-04-04" }
const step: ProgressView = { itemKey: roadside.id, status: "done", sourceVersion: roadside.sourceVersion, barrier: null, helpful: null, remindAt: null }
const build = (progress: ProgressView[], uses: BenefitUseView[]) =>
    preventionPlan([...policy.items, ...actions], [policy], progress, uses, "2026-07-01")

describe("owner prevention plan", () => {
    it("offers maintenance only for the matching branch, even with cross-domain perks", () => {
        const home = resolvePreventionPolicy({ ...input, lineOfBusiness: "home" }, now)
        expect(actionsForPolicy(home).some(a => a.id.endsWith(":home-water"))).toBe(true)
        expect(actionsForPolicy(home).some(a => a.id.endsWith(":vehicle-service"))).toBe(false)
        expect(actions.some(a => a.id.endsWith(":vehicle-inspection"))).toBe(true)
        expect(actions.some(a => a.id.endsWith(":home-water"))).toBe(false)
    })
    it("bounds personal usage without claiming a contractual frequency or reusing next year's log", () => {
        expect(dental.logPeriod).toMatchObject({ start: "2026-03-01", end: "2027-01-01" })
        expect(dental.period).toBeUndefined()
        expect(dental.healthRelated).toBe(true)
        const renewed = resolvePreventionPolicy(input, new Date("2027-01-02T10:00:00Z"))
        expect(renewed.items[0].logPeriod?.key).not.toEqual(record.periodKey)
        expect(renewed.items[0].logPeriod?.end).toBe("2027-03-01")
        expect(checkup.legacyCheckup).toBe(true)
        expect(checkup.logPeriod).toBeUndefined()
    })
    it("counts explicit usage only, apart from a check-up marked complete in its existing record", () => {
        const { plan, benefits } = build([step, { ...step, itemKey: checkup.id, sourceVersion: null }], [record])
        expect(benefits.map(b => b.status)).toEqual(["used","unknown","used"])
        expect(benefits[2].completed).toBe(true)
        expect(plan.every(row => row.item.kind !== "benefit")).toBe(true)
    })
    it("keeps stale, missing and prior-year records out of the unused count", () => {
        expect(build([], []).benefits.every(b => b.status === "unknown")).toBe(true)
        for (const use of [{ ...record, sourceVersion: "stale" }, { ...record, periodKey: "last-year" }]) {
            expect(build([], [use]).benefits[0]).toMatchObject({ status: "unknown", usedOn: null })
        }
        expect(build([], [{ ...record, status: "not_used", usedOn: null }]).benefits[0].status).toBe("unused")
    })
    it("ranks dated reminders first and excludes hidden policies, completed and dismissed actions", () => {
        const { plan } = build([{ ...step, status: "later", remindAt: "2026-08-03" },
            { ...step, itemKey: actions[0].id, sourceVersion: actions[0].sourceVersion, status: "dismissed" }], [])
        expect(plan[0].item.id).toBe(roadside.id)
        expect(plan.some(r => r.item.id === actions[0].id)).toBe(false)
        for (const excluded of [{ ...policy, historical: true }, { ...policy, upcoming: true }, { ...policy, id: "other" }]) {
            expect(preventionPlan(policy.items, [excluded], [], [], "2026-07-01")).toEqual({ plan: [], benefits: [] })
        }
    })
})
