/**
 * A perk reminder reaches a lock screen and an email preview. It used to carry
 * the insurer, the policy number, the perk's own text and its phone — on a
 * health policy, health information — and to send one message per perk.
 */
import { beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ policies: vi.fn(), recent: vi.fn(), send: vi.fn() }))
vi.mock("@/lib/db", () => ({
    db: { policy: { findMany: mocks.policies }, notificationEvent: { findMany: mocks.recent } },
}))
vi.mock("@/lib/notifications", () => ({ sendNotification: mocks.send }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))

import { runPerkReminderScan } from "@/lib/services/perk-reminder.service"

const perk = (name: string, reminderRecommended = true) => ({
    name: { el: name, en: name },
    description: { el: "Ψυχολογική υποστήριξη", en: "Mental health support" },
    perkType: "prevention",
    contactPhone: "2101234567",
    reminderRecommended,
})
const policy = (id: string, perks: unknown[]) => ({
    id,
    status: "active",
    startDate: new Date(Date.now() - 30 * 86_400_000),
    endDate: new Date(Date.now() + 200 * 86_400_000),
    acordData: { perksAndBenefits: perks },
    ownerUserId: "owner",
    insurerName: "Interamerican",
    policyNumber: "HL-123",
})

beforeEach(() => {
    vi.clearAllMocks()
    mocks.recent.mockResolvedValue([])
})

it("sends one generic message per policy, naming nothing from the policy", async () => {
    mocks.policies.mockResolvedValue([policy("p1", [perk("Check-up"), perk("Ψυχολόγος")])])
    expect(await runPerkReminderScan()).toMatchObject({ remindersGenerated: 1, errors: 0 })
    expect(mocks.send).toHaveBeenCalledTimes(1)
    const sent = JSON.stringify(mocks.send.mock.calls[0][0])
    for (const leaked of ["Interamerican", "HL-123", "Check-up", "Ψυχολ", "Mental", "2101234567"]) expect(sent).not.toContain(leaked)
    expect(mocks.send.mock.calls[0][0]).toMatchObject({ relatedObjectType: "policy", relatedObjectId: "p1" })
})

it("stays quiet about a policy reminded in the last 90 days, or with nothing to remind about", async () => {
    mocks.policies.mockResolvedValue([policy("p1", [perk("Check-up")]), policy("p2", [perk("Check-up", false)])])
    mocks.recent.mockResolvedValue([{ userId: "owner", relatedObjectId: "p1" }])
    expect(await runPerkReminderScan()).toMatchObject({ remindersGenerated: 0 })
    expect(mocks.send).not.toHaveBeenCalled()
})
