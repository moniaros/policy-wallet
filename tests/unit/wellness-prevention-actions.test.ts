import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUser: vi.fn(async () => ({ dbUser: { id: "u1", roles: "policyholder" } })) }))
vi.mock("@/lib/policy-access", () => ({ getPolicyAccess: vi.fn() }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: vi.fn(async () => ({written:1,deduped:false})) }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: { ensureAutomationThread: vi.fn(async () => ({ id: "t1" })) } }))
vi.mock("@/lib/db", () => ({
    db: {
        $transaction: vi.fn(async cb => cb(db)),
        healthBenefitUsage: { findFirst: vi.fn(), upsert: vi.fn(async () => ({})), findMany: vi.fn(), update: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 1 })) },
        userNotificationSettings: { upsert: vi.fn(async () => ({})), findMany: vi.fn() },
        customerRelationship: { findFirst: vi.fn() },
        healthRiskAssessment: { findFirst: vi.fn() },
        policyholderProfile: { findUnique: vi.fn() },
        healthShare: { upsert: vi.fn(async () => ({ id: "s1", updatedAt: new Date("2026-09-24T10:00:00Z") })), updateMany: vi.fn(async () => ({ count: 1 })) },
        policy: { findFirst: vi.fn(async () => ({ insurerName: "Εθνική", policyNumber: "P-9", status: "active", endDate: new Date("2027-06-30T00:00:00Z") })) },
    },
}))

import { db } from "@/lib/db"
import { getPolicyAccess } from "@/lib/policy-access"
import { emit } from "@/lib/notifications/dispatch"
import { setCheckupIntent, setDailyNudgeOptIn } from "@/app/(protected)/wellness/actions"
import { revokeHealthShare, shareHealthWithAdvisor } from "@/app/(protected)/wellness/share-actions"
import { mayDeliverCheckup, runCheckupReminderScan } from "@/lib/services/checkup-reminder.service"
import { runDailyNudge } from "@/lib/services/daily-nudge.service"
import { pickCheckupUsage, reminderWindow } from "@/lib/wellness/checkup-benefit"

beforeEach(() => vi.clearAllMocks())

describe("setCheckupIntent — the owner's own choice (brief P1)", () => {
    it("refuses a policy the caller does not OWN (family member / advisor included)", async () => {
        vi.mocked(getPolicyAccess).mockResolvedValue({ exists: true, isOwner: false, canRead: true } as any)
        expect(await setCheckupIntent({ policyId: "p1", choice: "done" })).toEqual({ error: "NOT_FOUND" })
        expect(db.healthBenefitUsage.upsert).not.toHaveBeenCalled()
        expect(emit).not.toHaveBeenCalled()
    })
    it("«done» maps to completed and asks for nothing medical", async () => {
        vi.mocked(getPolicyAccess).mockResolvedValue({ exists: true, isOwner: true } as any)
        await setCheckupIntent({ policyId: "p1", choice: "done" })
        const arg = vi.mocked(db.healthBenefitUsage.upsert).mock.calls[0][0] as any
        expect(arg.update).toMatchObject({ status: "completed", intent: null, remindAt: null })
        expect(Object.keys(arg.update)).not.toContain("note")
        expect(vi.mocked(emit).mock.calls.map(([event]) => JSON.parse(event.message.en))).toEqual([
            { source: "insurance_review", kind: "step_done" },
            { source: "insurance_review", kind: "benefit_used" },
        ])
    })
    it("«later» may have no reminder; a chosen date must be inside tomorrow … one year", async () => {
        vi.mocked(getPolicyAccess).mockResolvedValue({ exists: true, isOwner: true } as any)
        const w = reminderWindow()
        expect(await setCheckupIntent({ policyId: "p1", choice: "later" })).toMatchObject({ ok: true })
        expect((vi.mocked(db.healthBenefitUsage.upsert).mock.calls[0][0] as any).update.remindAt).toBeNull()
        vi.mocked(db.healthBenefitUsage.upsert).mockClear()
        expect(await setCheckupIntent({ policyId: "p1", choice: "later", remindAt: "2000-01-01" })).toEqual({ error: "INVALID_DATE" })
        await setCheckupIntent({ policyId: "p1", choice: "later", remindAt: w.min })
        const arg = vi.mocked(db.healthBenefitUsage.upsert).mock.calls[0][0] as any
        expect(emit).toHaveBeenCalledTimes(1)
        expect(JSON.parse(vi.mocked(emit).mock.calls[0][0].message.en)).toEqual({
            source: "insurance_review", kind: "reminder_on",
        })
        expect(arg.update.intent).toBe("later")
        expect(arg.update.remindedAt).toBeNull()
        expect(arg.update.remindAt.toISOString().slice(0, 10)).toBe(w.min)
    })
    it("a new choice cancels a reminder still pending on another year's row (one reminder per benefit)", async () => {
        vi.mocked(getPolicyAccess).mockResolvedValue({ exists: true, isOwner: true } as any)
        await setCheckupIntent({ policyId: "p1", choice: "done" })
        const arg = vi.mocked(db.healthBenefitUsage.updateMany).mock.calls[0][0] as any
        expect(arg.where).toMatchObject({ userId: "u1", policyKey: "p1", benefit: "annual_checkup", remindedAt: null })
        expect(arg.where.year).toHaveProperty("not")
        expect(arg.data).toEqual({ remindAt: null })
    })
})

describe("pickCheckupUsage — state survives the year boundary, never promises a past date", () => {
    const row = (o: Partial<{ policyKey: string; year: number; status: string; intent: string | null; remindAt: Date | null; remindedAt: Date | null }>) =>
        ({ policyKey: "p1", year: 2027, status: "available", intent: null, remindAt: null, remindedAt: null, ...o })
    it("a November «later» for February still reads on 1 January", () => {
        const u = pickCheckupUsage([row({ year: 2026, intent: "later", remindAt: new Date("2027-02-10T00:00:00Z") })], "p1", 2027)
        expect(u).toMatchObject({ intent: "later" })
        expect(u?.remindAt?.toISOString().slice(0, 10)).toBe("2027-02-10")
    })
    it("last year's «done» does not carry over", () => {
        expect(pickCheckupUsage([row({ year: 2026, status: "completed" })], "p1", 2027)).toBeNull()
    })
    it("this year's row wins; a sent reminder reads as no date", () => {
        const u = pickCheckupUsage([
            row({ year: 2026, intent: "later", remindAt: new Date("2027-03-01T00:00:00Z") }),
            row({ intent: "later", remindAt: new Date("2027-01-05T00:00:00Z"), remindedAt: new Date("2027-01-05T06:00:00Z") }),
        ], "p1", 2027)
        expect(u).toEqual({ status: "available", intent: "later", remindAt: null })
    })
    it("another policy's row is never used", () => {
        expect(pickCheckupUsage([row({ policyKey: "p2" })], "p1", 2027)).toBeNull()
    })
})

describe("daily nudge opt-in and job", () => {
    it("opt-in writes the person's own settings row", async () => {
        await setDailyNudgeOptIn(true)
        expect(vi.mocked(db.userNotificationSettings.upsert).mock.calls[0][0]).toMatchObject({ where: { userId: "u1" }, update: { dailyNudgeOptIn: true } })
    })
    it("the job asks only for opted-in users and sends one per Athens day", async () => {
        vi.mocked(db.userNotificationSettings.findMany).mockResolvedValue([{ userId: "a" }, { userId: "b" }] as any)
        const r = await runDailyNudge(new Date("2026-09-24T07:00:00Z"))
        expect(vi.mocked(db.userNotificationSettings.findMany).mock.calls[0][0]).toMatchObject({ where: { dailyNudgeOptIn: true } })
        expect(r.sent).toBe(2)
        const keys = vi.mocked(emit).mock.calls.map((c) => (c[0] as any).dedupeKey)
        expect(keys).toEqual(["daily_nudge:2026-09-24", "daily_nudge:2026-09-24"])
        expect(vi.mocked(emit).mock.calls.every((c) => (c[0] as any).event === "daily_nudge")).toBe(true)
    })
})

describe("check-up reminder scan — only what the person asked for", () => {
    it("rejects a superseded December reminder before creating the January event", async () => {
        vi.mocked(db.healthBenefitUsage.findMany).mockResolvedValueOnce([{
            id: "dec", userId: "u1", policyKey: "p1", year: 2026, remindAt: new Date("2027-01-01"),
        }] as any)
        vi.mocked(db.healthBenefitUsage.findFirst).mockResolvedValueOnce({ id: "jan" } as any)
        const result = await runCheckupReminderScan(new Date("2026-12-31T22:01:00Z"))
        expect(result).toMatchObject({ reminded: 0, cancelled: 1, errors: [] })
        expect(db.healthBenefitUsage.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId: "u1", policyKey: "p1", benefit: "annual_checkup", year: { gt: 2026 } },
        }))
        expect(emit).not.toHaveBeenCalled()
    })
    it("cancels the old reminder when its document is gone with the hub enabled", async () => {
        vi.stubEnv("PREVENTION_HUB_ENABLED", "1")
        try {
            vi.mocked(db.healthBenefitUsage.findMany).mockResolvedValueOnce([{ id: "r1", userId: "u1", policyKey: "p1", remindAt: new Date("2026-09-24") }] as any)
            vi.mocked(db.policy.findFirst).mockResolvedValueOnce({
                id: "p1", status: "active", lineOfBusiness: "health", endDate: new Date("2027-01-01"), documents: [],
                acordData: { health: { annualCheckupIncluded: true }, extraction: { documentId: "gone" } },
            } as any)
            expect((await runCheckupReminderScan(new Date("2026-09-24T06:00:00Z"))).reminded).toBe(0)
            expect(emit).not.toHaveBeenCalled()
        } finally { vi.unstubAllEnvs() }
    })
    it("checks the original owner, date, current choice and policy again after quiet hours", async () => {
        const now = new Date("2026-09-24T06:00:00Z")
        const event = { userId: "u1", dedupeKey: "benefit_reminder:r1:2026-09-24" }
        const current = { userId: "u1", policyKey: "p1", year: 2026, status: "available", intent: "later",
            remindAt: new Date("2026-09-24"), remindedAt: now }
        const find = vi.mocked(db.healthBenefitUsage.findFirst)
        find.mockResolvedValueOnce(current as any)
        expect(await mayDeliverCheckup(event, now)).toBe(true)
        expect(find).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: "r1", userId: "u1", benefit: "annual_checkup" },
        }))
        for (const change of [{ status: "archived" }, { status: "completed" }, { intent: "not_relevant" }, { remindAt: null },
            { remindAt: new Date("2026-09-25") }, { remindedAt: null }]) {
            find.mockResolvedValueOnce({ ...current, ...change } as any)
            expect(await mayDeliverCheckup(event, now)).toBe(false)
        }
        find.mockResolvedValueOnce(current as any)
        vi.mocked(db.policy.findFirst).mockResolvedValueOnce(null)
        expect(await mayDeliverCheckup(event, now)).toBe(false)
        find.mockResolvedValueOnce({ ...current, year: 2025 } as any).mockResolvedValueOnce({ id: "new" } as any)
        expect(await mayDeliverCheckup(event, now)).toBe(false)
        expect(await mayDeliverCheckup({ ...event, dedupeKey: null }, now)).toBe(false)
    })
    it("queries arrived, unsent, not-done, not-«not relevant» rows; sends once and stamps", async () => {
        vi.mocked(db.healthBenefitUsage.findMany).mockResolvedValue([{ id: "r1", userId: "u1", policyKey: "p1", remindAt: new Date("2026-09-24T00:00:00Z") }] as any)
        const r = await runCheckupReminderScan(new Date("2026-09-24T06:00:00Z"))
        const where = (vi.mocked(db.healthBenefitUsage.findMany).mock.calls[0][0] as any).where
        expect(where).toMatchObject({ benefit: "annual_checkup", remindedAt: null, status: { notIn: ["completed", "archived"] } })
        expect(where.OR).toEqual([{ intent: null }, { intent: { not: "not_relevant" } }])
        expect(r.reminded).toBe(1)
        expect((vi.mocked(emit).mock.calls[0][0] as any).dedupeKey).toBe("benefit_reminder:r1:2026-09-24")
        const sent = vi.mocked(emit).mock.calls[0][0]
        expect(sent).toMatchObject({ relatedObjectType: "prevention", relatedObjectId: expect.stringMatching(/^return:[a-f0-9-]{36}$/) })
        expect(JSON.stringify(sent)).not.toMatch(/P-9|Εθνική|check-up|ετήσιος έλεγχος/i)
        expect(vi.mocked(db.healthBenefitUsage.updateMany).mock.calls[0][0]).toMatchObject({ where: { id: "r1", remindedAt: null } })
    })
    it.each([
        ["deleted", null],
        ["future", { status: "active", startDate: new Date("2026-10-01"), endDate: new Date("2027-10-01") }],
        ["cancelled", { insurerName: "Εθνική", policyNumber: "P-9", status: "cancelled", endDate: new Date("2027-06-30T00:00:00Z") }],
        ["expired", { insurerName: "Εθνική", policyNumber: "P-9", status: "active", endDate: new Date("2026-01-31T00:00:00Z") }],
    ])("a %s policy cancels the reminder instead of sending it", async (_label, policy) => {
        vi.mocked(db.healthBenefitUsage.findMany).mockResolvedValue([{ id: "r1", userId: "u1", policyKey: "p1", remindAt: new Date("2026-09-24T00:00:00Z") }] as any)
        vi.mocked(db.policy.findFirst).mockResolvedValueOnce(policy as any)
        const r = await runCheckupReminderScan(new Date("2026-09-24T06:00:00Z"))
        expect(emit).not.toHaveBeenCalled()
        expect(r).toMatchObject({ reminded: 0, cancelled: 1 })
        expect(db.healthBenefitUsage.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({ id: "r1", remindedAt: null, remindAt: new Date("2026-09-24") }), data: { remindAt: null } })
    })
})

describe("health share — consent, own living relationship, no values in the channel", () => {
    it("without consent nothing is read", async () => {
        expect(await shareHealthWithAdvisor({ relationshipId: "rel", scope: "both", consent: false })).toEqual({ error: "CONSENT_REQUIRED" })
        expect(db.customerRelationship.findFirst).not.toHaveBeenCalled()
    })
    it("only the caller's own, not-ended relationship", async () => {
        vi.mocked(db.customerRelationship.findFirst).mockResolvedValue(null)
        expect(await shareHealthWithAdvisor({ relationshipId: "rel", scope: "profile", consent: true })).toEqual({ error: "NOT_FOUND" })
        const where = (vi.mocked(db.customerRelationship.findFirst).mock.calls[0][0] as any).where
        expect(where).toMatchObject({ id: "rel", policyholderUserId: "u1" })
        expect(where.status.notIn).toEqual(["inactive", "terminated"])
    })
    it("writes a minimised snapshot; the notification carries no health value", async () => {
        vi.mocked(db.customerRelationship.findFirst).mockResolvedValue({ id: "rel", agentUserId: "ag" } as any)
        vi.mocked(db.policyholderProfile.findUnique).mockResolvedValue({ smokingStatus: "never" } as any)
        expect(await shareHealthWithAdvisor({ relationshipId: "rel", scope: "profile", consent: true })).toEqual({ ok: true })
        const snap = (vi.mocked(db.healthShare.upsert).mock.calls[0][0] as any).create.snapshot
        expect(JSON.stringify(snap)).not.toMatch(/glucose|checks/)
        const note = vi.mocked(emit).mock.calls[0][0] as any
        expect(note.event).toBe("health_share_received")
        expect(note.userId).toBe("ag")
        expect(JSON.stringify(note)).not.toMatch(/55|elevated|metabolic/)
    })
    it("revoke is scoped to the caller's own active share and empties the snapshot", async () => {
        await revokeHealthShare("s1")
        const arg = vi.mocked(db.healthShare.updateMany).mock.calls[0][0] as any
        expect(arg.where).toEqual({ id: "s1", userId: "u1", status: "active" })
        expect(arg.data.status).toBe("revoked")
        expect(String(arg.data.snapshot)).toMatch(/DbNull/)
    })
})

it("bounds the legacy reminder by the current schedule and rejects a withdrawn benefit", async () => {
    vi.mocked(getPolicyAccess).mockResolvedValue({ exists: true, isOwner: true } as any)
    const { min, max } = reminderWindow()
    const active = { status: "active", endDate: new Date(min) }
    vi.mocked(db.policy.findFirst).mockResolvedValueOnce(active as any)
    expect(await setCheckupIntent({ policyId: "p1", choice: "later", remindAt: max })).toEqual({ error: "INVALID_DATE" })
    vi.mocked(db.policy.findFirst).mockResolvedValueOnce({ ...active, acordData: { health: { annualCheckupIncluded: false } } } as any)
    expect(await setCheckupIntent({ policyId: "p1", choice: "later", remindAt: min })).toEqual({ error: "SOURCE_CHANGED" })
    expect(db.healthBenefitUsage.upsert).not.toHaveBeenCalled()
})
