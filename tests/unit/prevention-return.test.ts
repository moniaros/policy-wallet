import { beforeEach, expect, it, vi } from "vitest"
import { notificationActionPath } from "@/lib/notifications/links"
import { reminderReturn } from "@/lib/prevention/reminder-return"

const mocks = vi.hoisted(() => ({ find: vi.fn(), policy: vi.fn(), item: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { notificationEvent: { findFirst: mocks.find } } }))
vi.mock("@/lib/services/checkup-reminder.service", () => ({ currentCheckupPolicy: mocks.policy }))
vi.mock("@/lib/prevention/reminders", () => ({ currentReminderItem: mocks.item }))
const now = new Date("2026-12-23T09:00:00Z")
const token = "b15aa444-4237-4e00-b425-c4bc867eacfc"
const relatedObjectId = "return:" + token
beforeEach(() => { vi.resetAllMocks() })

it("preserves a private reference through sign-in and keeps old links working", () => {
    expect(notificationActionPath("prevention", relatedObjectId)).toBe("/wellness?reminder=" + token)
    expect(notificationActionPath("prevention", "benefit")).toBe("/wellness#benefit")
    expect(notificationActionPath("prevention", "action:p:home-water")).toBe("/wellness#action%3Ap%3Ahome-water")
})

it("requires a sent delivery for the signed-in recipient and rejects malformed references", async () => {
    for (const bad of ["", "benefit", [token, token], token + "?"]) {
        expect(await reminderReturn("other", bad, now)).toBeNull()
    }
    expect(mocks.find).not.toHaveBeenCalled()
    mocks.find.mockResolvedValue(null)
    expect(await reminderReturn("other", token, now)).toBeNull()
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: "other", relatedObjectType: "prevention", relatedObjectId, status: "sent" },
    }))
    expect(mocks.policy).not.toHaveBeenCalled()
    expect(mocks.item).not.toHaveBeenCalled()
})

it("resolves only the current occurrence, never an unrelated fallback", async () => {
    mocks.find.mockResolvedValue({ eventType: "benefit_reminder", relatedObjectId, userId: "owner" })
    mocks.policy.mockResolvedValueOnce("second").mockResolvedValueOnce(null)
    expect(await reminderReturn("owner", token, now)).toEqual({ kind: "annual", policyId: "second" })
    expect(await reminderReturn("owner", token, now)).toBeNull()
    expect(mocks.item).not.toHaveBeenCalled()
    mocks.find.mockResolvedValue({ eventType: "prevention_reminder", relatedObjectId, userId: "owner" })
    mocks.item.mockResolvedValueOnce("action:p:home-water").mockResolvedValueOnce(null)
    expect(await reminderReturn("owner", token, now)).toEqual({ kind: "step", itemId: "action:p:home-water" })
    expect(await reminderReturn("owner", token, now)).toBeNull()
})
