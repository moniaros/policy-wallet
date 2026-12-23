import { describe, expect, it } from "vitest"
import { resolvePreventionPolicy } from "@/lib/prevention/benefits"
import { preventionPlan } from "@/lib/prevention/plan"
import { agenda } from "@/lib/review/agenda"
import { getTranslations } from "@/lib/i18n"
import { buildTodo, leadingTodo, type TodoPolicy, type TodoRequest } from "@/lib/todo/build"
import type { AgendaData } from "@/lib/review/signals"
import { asksAbout } from "@/lib/review/scenarios"
import { policyTitleLines } from "@/lib/wallet/policy-title"

const now = new Date("2026-12-22T10:00:00Z")
const today = "2026-12-22"
const policy = (over: Partial<TodoPolicy> = {}): TodoPolicy => ({
    id: "car",
    lineOfBusiness: "motor",
    status: "active",
    startDate: new Date("2026-03-01"),
    endDate: new Date("2027-11-01"),
    acordData: { vehicle: { make: "Toyota", model: "Yaris", plateNumber: "ΙΚΖ-4821" } },
    lastAnalyzedAt: new Date("2026-03-02"),
    insurerName: "Interamerican",
    policyNumber: "MOT-1",
    documentCount: 1,
    ...over,
})
const permission = { paid: false, family: false, monitor: false, advice: false }
const review = (active: AgendaData["active"] = []): AgendaData => ({ today, plan: [], records: [], permission, active })
function build(over: { policies?: TodoPolicy[]; requests?: TodoRequest[]; findings?: number; review?: AgendaData; language?: "el" | "en" } = {}) {
    const policies = over.policies ?? [policy()]
    const language = over.language ?? "el"
    return buildTodo({
        review: over.review ?? review(),
        policies,
        names: policyTitleLines(policies, language),
        requests: over.requests ?? [],
        findings: over.findings ?? 0,
        language,
        copy: getTranslations(language).todo,
        unreadReasons: getTranslations(language).policyholderExperience.analysisRow,
        deepAnalysisAvailable: true,
        now,
    })
}
const ending = (end: string): AgendaData["active"] => [{ id: "car", label: "Toyota Yaris · ΙΚΖ-4821", duties: [], end }]

describe("the to-do list", () => {
    it("is empty when nothing is open, and still says how much it looked at", () => {
        expect(build()).toEqual({ now: [], soon: [], anytime: [], ideas: [], checked: 1 })
        expect(build({ policies: [] }).checked).toBe(0)
    })

    it("asks about a policy that ended recently, by the car's name and with the days gone", () => {
        const { now: waiting } = build({ policies: [policy({ startDate: new Date("2025-12-10"), endDate: new Date("2026-12-10") })] })
        expect(waiting).toHaveLength(1)
        expect(waiting[0]).toMatchObject({ kind: "ended", context: "Toyota Yaris · ΙΚΖ-4821 · Έληξε", when: { day: "2026-12-10", overdue: true } })
        expect(waiting[0].when!.label).toContain("12")
    })

    it("keeps an old loose end without calling it urgent", () => {
        const list = build({ policies: [policy({ startDate: new Date("2025-03-01"), endDate: new Date("2026-03-01") })] })
        expect(list.now).toEqual([])
        expect(list.anytime.map((i) => i.kind)).toEqual(["ended"])
    })

    it("sorts an ending policy by how near it is: now, soon, and not yet", () => {
        expect(build({ review: review(ending("2027-01-05")) }).now.map((i) => i.kind)).toEqual(["ending"])
        expect(build({ review: review(ending("2027-02-20")) }).soon.map((i) => i.kind)).toEqual(["ending"])
        expect(build({ review: review(ending("2027-06-20")) })).toMatchObject({ now: [], soon: [], anytime: [] })
    })

    it("lists a reminder due months from now with its day, instead of dropping it", () => {
        const list = build({ requests: [{ id: "far", source: "task", title: "ΚΤΕΟ", dueDate: new Date("2027-04-22T09:00:00Z") }] })
        expect(list.anytime).toMatchObject([{ kind: "reminder", taskId: "far", when: { day: "2027-04-22", overdue: false } }])
    })

    it("says why a document was not read beside the form that replaces it", () => {
        const blocked = policy({ status: "action_needed", lastAnalyzedAt: null, acordData: { processingError: { code: "TOKEN_LIMIT_BLOCKED" } } })
        const [item] = build({ policies: [blocked] }).anytime
        expect(item).toMatchObject({ kind: "details", href: "/wallet/car/edit" })
        expect(item.context).toContain("εξαντλήθηκε το μηνιαίο όριο")
    })

    it("does not count a cancelled policy, or one still being read, as checked", () => {
        expect(build({ policies: [policy(), policy({ id: "b", status: "cancelled" }), policy({ id: "c", status: "analyzing" })] }).checked).toBe(1)
    })

    it("puts an advisor's questionnaire among what waits now, date or not", () => {
        const list = build({ requests: [{ id: "q", source: "questionnaire", title: "Ερωτηματολόγιο", actionUrl: "/tasks/q" }] })
        expect(list.now).toMatchObject([{ kind: "request", href: "/tasks/q" }])
        expect(list.now[0].taskId).toBeUndefined()
    })

    it("lets the person tick off only a reminder of their own", () => {
        const list = build({ requests: [{ id: "t", source: "task", title: "Κλήση", dueDate: new Date("2026-12-23T09:00:00Z") }] })
        expect(list.now).toMatchObject([{ kind: "reminder", taskId: "t" }])
        expect(list.now[0].when!.label).toContain(getTranslations("el").todo.tomorrow)
    })

    it("names a document that could not be read, and only when there is one", () => {
        const failed = { lastAnalyzedAt: null, status: "incomplete" }
        const kinds = (p: TodoPolicy) => build({ policies: [p] }).now.map((i) => i.kind)
        expect(kinds(policy(failed))).toEqual(["document"])
        expect(kinds(policy({ ...failed, documentCount: 0 }))).toEqual([])
    })

    it("mentions findings once, never a severity, and never ahead of a date", () => {
        const list = build({ findings: 3 })
        expect(list.anytime).toMatchObject([{ kind: "findings", href: "/protection" }])
        expect(leadingTodo(list, today)).toBeNull()
    })

    it("keeps benefits and ideas apart: nobody is waiting for them", () => {
        const item = { id: "b1", origin: "benefit", kind: "benefit", state: "documented", title: { el: "Οδική βοήθεια", en: "Roadside assistance" } }
        const plan = [{ item, policy: { id: "car", label: "Toyota Yaris", expires: null }, date: null, deadline: null, status: null, stale: false, changed: false }]
        const list = build({ review: { ...review(), plan } as unknown as AgendaData })
        expect(list).toMatchObject({ now: [], soon: [], anytime: [], ideas: [{ title: "Οδική βοήθεια", href: "/wellness#b1" }] })
        expect(leadingTodo(list, today)).toBeNull()
    })

    it("speaks both languages", () => {
        const args = { policies: [policy({ startDate: new Date("2025-12-10"), endDate: new Date("2026-12-10") })] }
        expect(build({ ...args, language: "en" }).now[0].title).not.toBe(build(args).now[0].title)
    })
})

describe("what the home leads with", () => {
    it.each(["el", "en"] as const)("keeps the same verified first action in %s, in either upload order", language => {
        const text = "Send proof by " + today
        const home = resolvePreventionPolicy({
            id: "home", status: "active", lineOfBusiness: "home", endDate: "2027-10-01",
            acordData: { conditions: [{ text, dueBy: today }], health: { annualCheckupIncluded: true },
                extraction: { documentId: "doc", sources: {
                    "acordData.conditions.0": { snippet: text, verified: true, page: 1 },
                } } },
        }, now)
        const duty = home.requirements![0]
        const other = { ...duty, id: duty.id + "-2" }
        const requests: TodoRequest[] = [{ id: "q", source: "questionnaire", title: "Q" }]
        const step = { itemKey: duty.id, sourceVersion: duty.sourceVersion, status: "planned",
            remindAt: "2026-12-21", helpful: null, barrier: null }
        for (const pair of [[other, duty], [duty, other]]) {
            const { plan, benefits } = preventionPlan([...pair, duty, ...home.items], [home], [step], [], today)
            const data = { ...review(), plan }
            const list = build({ language, review: data, requests })
            expect(benefits[0].status).toBe("unknown")
            expect(plan[0]).toMatchObject({ item: { id: duty.id }, date: today, dateType: "duty" })
            expect(agenda(data, language).next?.id).toBe(duty.id)
            expect(leadingTodo(list, today)).toMatchObject({ href: "/wellness#" + duty.id, when: { day: today } })
            expect(list.now.map(x => x.id)).toEqual([duty.id, other.id, "questionnaire-q"])
        }
        const changed = preventionPlan([duty], [home], [{ ...step, sourceVersion: "older" }], [], today)
        expect(build({ review: { ...review(), plan: changed.plan }, requests }).now[0].kind).toBe("request")
    })

    it("leads with what waits now, then with a policy ending within a month", () => {
        expect(leadingTodo(build({ review: review(ending("2027-01-05")) }), today)?.kind).toBe("ending")
        expect(leadingTodo(build({ review: review(ending("2027-01-15")) }), today)?.kind).toBe("ending")
        expect(leadingTodo(build({ review: review(ending("2027-02-20")) }), today)).toBeNull()
    })
})

describe("a what-if question goes only to policies it is about", () => {
    it("a windscreen is a motor question; paperwork is everybody's", () => {
        expect(asksAbout("glassCase", "motor")).toBe(true)
        expect(asksAbout("glassCase", "health")).toBe(false)
        expect(asksAbout("glassCase", "pet")).toBe(false)
        expect(asksAbout("clinicCase", "health")).toBe(true)
        expect(asksAbout("docsCase", "pet")).toBe(true)
    })
})
