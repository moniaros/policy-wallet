import { agenda } from "@/lib/review/agenda"
import { followUps, type AgendaData } from "@/lib/review/signals"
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

describe("shared monthly priorities", () => {
    const view = {
        today: "2026-07-01",
        permission: { paid: true, family: true },
        records: [
            { id: "a", policyId: "p", details: { kind: "calendar", title: "Appointment", date: "2026-07-03" } },
        ],
        plan: build([{ ...step, status: "planned", plannedFor: "2026-07-04" }], []).plan,
        active: [{ id: "p", label: "Home", end: "2026-07-17", duties: [] }],
    } as unknown as AgendaData
    it("uses the same earliest actionable item in both languages and links to the record", () => {
        for (const lang of ["en", "el"] as const) {
            const result = agenda(view, lang)
            expect(result.next?.href).toBe("/review?view=family#record-a")
            expect(result.tasks.map((t) => t.date)).toEqual(["2026-07-03", "2026-07-04", "2026-07-17"])
        }
    })
    it("distinguishes a reminder from a deadline and does not invent a benefit end at policy expiry", () => {
        const duty = { ...actions[0], origin: "condition" as const, state: "documented" as const, dueOn: "2026-07-02" }
        const reminder = { ...step, status: "planned", plannedFor: "2026-08-30" }
        for (const items of [[roadside, duty], [duty, roadside]]) {
            const open = (remindAt: string | null) =>
                preventionPlan(items, [policy], [{ ...reminder, remindAt }], [], view.today).plan
            expect(open(null)[0].item.id).toBe(duty.id)
            const plan = open(view.today)
            expect(plan[0]).toMatchObject({ dateType: "reminder", item: { id: roadside.id } })
            expect(agenda({ ...view, plan }, "el").next?.href).toBe("/wellness#" + roadside.id)
        }
        const plan = preventionPlan([{ ...dental, state: "documented" }], [{ ...policy, expires: "2026-07-03" }], [], [], view.today).plan
        expect(agenda({ ...view, plan, active: [], records: [] }, "en").next?.date).toBeNull()
    })
    it("keeps a missed appointment on screen without redelivering or disclosing after downgrade", () => {
        const late = { ...view, today: "2026-07-06" }
        expect(agenda(late, "en").next?.id).toBe("a")
        expect(followUps(late)).toEqual([])
        expect(agenda({ ...late, permission: { ...view.permission, family: false } }, "el").next?.id).toBe(
            roadside.id,
        )
    })
    it("does not reactivate an already finished step when the wording changes", () => {
        const { plan, benefits } = build([{ ...step, sourceVersion: "old" }], [])
        expect(plan.some(r => r.item.id === roadside.id)).toBe(false)
        expect(benefits.find(r => r.item.id === roadside.id)).toMatchObject({ changed: true, status: "unknown" })
    })
    it("flags a changed source without restarting the old dismissed reminder", () => {
        const { plan, benefits } = build(
            [{ ...step, sourceVersion: "old", status: "dismissed", remindAt: "2026-07-03" }],
            [],
        )
        expect(benefits.find((b) => b.item.id === roadside.id)).toMatchObject({ changed: true, reminder: null })
        expect(plan.some((b) => b.item.id === roadside.id)).toBe(false)
    })
})
