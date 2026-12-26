import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({
    auth: vi.fn(), relation: vi.fn(), later: vi.fn(async (_a: any): Promise<any> => null), upsert: vi.fn(async (_a: any) => ({})), remove: vi.fn(async (_a: any) => ({ count: 1 })),
    task: vi.fn(async (_a: any) => ({})), untask: vi.fn(async (_a: any) => ({ count: 1 })), touch: vi.fn(async (_a: any) => ({})),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: m.auth }))
vi.mock("@/lib/db", () => ({ db: {
    customerRelationship: { findFirst: m.relation, update: m.touch }, reviewEntry: { findFirst: m.later, upsert: m.upsert, deleteMany: m.remove },
    userTask: { upsert: m.task, deleteMany: m.untask }, $transaction: (work: Promise<unknown>[]) => Promise.all(work),
} }))
import { removeClientMeeting, saveClientMeeting } from "@/app/(protected)/customers/[id]/risk/meeting-actions"
import { removeBusinessPlan, saveBusinessPlan } from "@/app/(protected)/insights/business/actions"
import { SUBJECT_KINDS, MEETING_KIND } from "@/lib/risk/decisions"
import { agendaEmpty, meetingAgenda } from "@/lib/risk/meeting"
import type { PlanRisk, RiskWorkspace } from "@/lib/risk/workspace"
import { renewalStakes } from "@/lib/risk/renewal-stakes"

const meeting = { date: "2026-01-10", topics: ["Σεισμός"], note: "" }
const plan = { scenario: { type: "clients" as const, count: 3 }, note: "Επικοινωνία", done: false, loss: 100, of: "premium" as const }
beforeEach(() => {
    vi.clearAllMocks()
    m.auth.mockResolvedValue({ dbUser: { id: "agent", roles: "agent", preferredLanguage: "el" } })
    m.relation.mockResolvedValue({ id: "r", lastInteractionAt: null })
    m.later.mockResolvedValue(null)
})

describe("recording a meeting", () => {
    it("refuses a visitor, a policyholder, a stranger's client and a day that has not come", async () => {
        m.auth.mockResolvedValueOnce(null)
        expect((await saveClientMeeting({ customerId: "c", meeting })).success).toBe(false)
        m.auth.mockResolvedValueOnce({ dbUser: { id: "x", roles: "policyholder" } })
        expect((await saveClientMeeting({ customerId: "c", meeting })).success).toBe(false)
        m.relation.mockResolvedValueOnce(null)
        expect((await saveClientMeeting({ customerId: "c", meeting })).success).toBe(false)
        expect((await saveClientMeeting({ customerId: "c", meeting: { ...meeting, date: "2999-01-01" } })).success).toBe(false)
        expect(m.upsert).not.toHaveBeenCalled()
    })
    it("keeps the advisor's row about the client, and a next contact that names nobody", async () => {
        expect((await saveClientMeeting({ customerId: "c", meeting: { ...meeting, next: "2027-02-01" } })).success).toBe(true)
        expect(m.upsert.mock.calls[0][0].create).toMatchObject({ userId: "agent", recipientId: "c", key: "c:meeting:2026-01-10", kind: MEETING_KIND })
        // Erasure of the client removes tasks by this address.
        expect(m.task.mock.calls[0][0].create).toMatchObject({ userId: "agent", title: "Επόμενη επικοινωνία με πελάτη", actionUrl: "/customers/c/risk?view=meeting" })
        expect(m.touch).toHaveBeenCalledOnce()
        expect(SUBJECT_KINDS).toContain(MEETING_KIND)
    })
    it("leaves the next contact alone when an older meeting is filled in later", async () => {
        m.later.mockResolvedValue({ id: "newer" })
        m.relation.mockResolvedValue({ id: "r", lastInteractionAt: new Date("2026-06-01") })
        await saveClientMeeting({ customerId: "c", meeting })
        expect(m.task).not.toHaveBeenCalled()
        expect(m.untask).not.toHaveBeenCalled()
        expect(m.touch).not.toHaveBeenCalled()
    })
    it("deletes only the writer's own record", async () => {
        expect((await removeClientMeeting({ customerId: "c", entryId: "e" })).success).toBe(false)
        expect(m.later.mock.calls[0][0].where).toMatchObject({ id: "e", userId: "agent", kind: MEETING_KIND, recipientId: "c" })
        expect(m.remove).not.toHaveBeenCalled()
    })
})

describe("a business plan", () => {
    it("is written only by an advisor, for themselves, and returns on its date", async () => {
        m.auth.mockResolvedValueOnce({ dbUser: { id: "x", roles: "policyholder" } })
        expect((await saveBusinessPlan(plan)).success).toBe(false)
        expect((await saveBusinessPlan({ ...plan, due: "2027-03-01" })).success).toBe(true)
        expect(m.upsert.mock.calls[0][0].create).toMatchObject({ userId: "agent", key: "clients" })
        expect(m.task.mock.calls[0][0].create).toMatchObject({ actionUrl: "/insights/business#plans" })
        await saveBusinessPlan({ ...plan, due: "2027-03-01", done: true })
        expect(m.untask).toHaveBeenCalledOnce()
    })
    it("is deleted only by its owner", async () => {
        expect((await removeBusinessPlan("e")).success).toBe(false)
        expect(m.later.mock.calls[0][0].where).toMatchObject({ id: "e", userId: "agent" })
    })
})

const risk = (over: Partial<PlanRisk>): PlanRisk => ({ id: "r", name: "Κ", status: "protection_gap", priority: "high", explanation: "", why: "", impact: "", options: [], caveats: [], missing: [], coveredBy: [], decision: null, ...over })
const workspace = (over: Partial<RiskWorkspace>): RiskWorkspace => ({
    subjectId: "c", risks: [], notApplicable: 0, household: { income: null, savings: null, mortgage: null, loans: null }, profileShared: true,
    owns: { home: null, car: null, business: null }, policies: [], lapsed: 0, figures: null, ...over,
})
const now = new Date("2026-12-26T10:00:00Z")

describe("the agenda", () => {
    it("lists what ends within 90 days, and says nothing about a policy with no end", () => {
        const policy = (id: string, ends: string | null) => ({ id, title: id, ends, family: "home" as const, insuredValue: null, rebuildCost: null, vehicleValue: null, events: {} })
        const agenda = meetingAgenda(workspace({ policies: [policy("late", "2027-03-01"), policy("soon", "2027-01-05"), policy("far", "2027-12-01"), policy("none", null)] as never }), "2026-12-26", now)
        expect(agenda.renewals.map((r) => r.id)).toEqual(["soon", "late"])
    })
    it("asks first for the fact that settles most risks", () => {
        const agenda = meetingAgenda(workspace({ risks: [
            risk({ id: "1", name: "Α", status: "needs_review", missing: ["Εισόδημα"] }), risk({ id: "2", name: "Β", status: "needs_review", missing: ["Παιδιά", "Εισόδημα"] }), risk({ id: "3" }),
        ] }), "2026-12-26", now)
        expect(agenda.ask).toEqual([{ fact: "Εισόδημα", risks: ["Α", "Β"] }, { fact: "Παιδιά", risks: ["Β"] }])
        expect(agenda.decide.map((r) => r.id)).toEqual(["3"])
        expect(agendaEmpty(agenda, 0)).toBe(false)
        expect(agendaEmpty(meetingAgenda(workspace({}), "2026-12-26", now), 0)).toBe(true)
    })
})

describe("what stops with a policy", () => {
    const home = (states: Record<string, boolean>) => ({ lineOfBusiness: "home", acordData: { coverages: Object.entries(states).map(([name, on]) => ({ name, status: on ? "included" : "excluded" })), property: { insuredValue: 90000 } } })
    it("names only what the document states as covered", () => {
        const stakes = renewalStakes(home({ "Σεισμός": true, "Πλημμύρα": false }), [])
        expect(stakes.map((s) => s.event)).toContain("earthquake")
        expect(stakes.map((s) => s.event)).not.toContain("flood")
    })
    it("never offers another building as a replacement", () => {
        expect(renewalStakes(home({ "Σεισμός": true }), [home({ "Σεισμός": true })]).find((s) => s.event === "earthquake")?.elsewhere).toBeNull()
    })
})
