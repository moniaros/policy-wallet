import { beforeEach, expect, it, vi } from "vitest"
const mock = vi.hoisted(() => ({
    overview: vi.fn(),
    rights: vi.fn(),
    findMany: vi.fn(),
    last: vi.fn(),
    emit: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
    db: { reviewEntry: { findMany: mock.findMany }, notificationEvent: { findFirst: mock.last } },
}))
vi.mock("@/lib/review/service", () => ({ overview: mock.overview, rights: mock.rights }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: mock.emit }))
import { checkReview, scanReviews, mayRetryReview } from "@/lib/review/monitor"
const now = new Date("2026-05-01T04:30:00Z")
function setup(cadence = "weekly", email = false, done = false) {
    const settings = { id: "settings", userId: "owner", details: { kind: "settings", cadence, email, lead: 30 } }
    mock.findMany.mockResolvedValue([settings])
    const permission = { paid: true, family: true, monitor: true, advice: true }
    mock.rights.mockResolvedValue(permission)
    mock.overview.mockResolvedValue({
        today: "2026-05-01",
        active: [],
        benefits: [],
        plan: [],
        permission,
        records: [
            settings,
            {
                id: "private-id",
                details: { kind: "calendar", title: "Sensitive appointment", date: "2026-05-08", done },
            },
        ],
    })
    mock.emit.mockResolvedValue({ written: 1, failed: [] })
    return permission
}
beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv("PREVENTION_HUB_ENABLED", "1")
    setup()
})
it("only emits a generic cue, then skips identical weekly items", async () => {
    expect((await scanReviews(now)).written).toBe(1)
    const event = mock.emit.mock.calls[0][0]
    expect(event.only).toEqual(["in_app"])
    expect(event.dedupeKey).toBe("review:weekly:2026-04-27")
    expect(JSON.stringify(event)).not.toMatch(/appointment|private-id|2026-05-08/)
    mock.last.mockResolvedValue({ relatedObjectId: event.relatedObjectId, createdAt: new Date("2026-04-01") })
    expect((await scanReviews(now)).written).toBe(0)
})
it("honours email consent and rechecks access and completed items on retry", async () => {
    setup("monthly", true)
    await scanReviews(now)
    expect(mock.emit.mock.calls[0][0].only).toEqual(["in_app", "email"])
    expect(await mayRetryReview("owner", "email", now)).toBe(true)
    setup("monthly", false)
    expect(await mayRetryReview("owner", "email", now)).toBe(false)
    setup("daily", true, true)
    expect(await mayRetryReview("owner", "in_app", now)).toBe(false)
    expect((await scanReviews(now)).written).toBe(0)
    setup("monthly", true).monitor = false
    expect(await mayRetryReview("owner", "email", now)).toBe(false)
    expect((await scanReviews(now)).written).toBe(0)
})
it("does no work for disabled or opted-out accounts", async () => {
    setup("off")
    await scanReviews(now)
    expect(mock.overview).not.toHaveBeenCalled()
    vi.stubEnv("PREVENTION_HUB_ENABLED", "0")
    await scanReviews(now)
    expect(mock.findMany).toHaveBeenCalledTimes(1)
    expect(mock.emit).not.toHaveBeenCalled()
})

it("checks only the signed-in owner and applies the same cooldown to the scheduled job", async () => {
    expect((await checkReview("owner", now)).status).toBe("checkComplete")
    expect(mock.findMany).not.toHaveBeenCalled()
    expect(mock.overview).toHaveBeenCalledWith("owner", now)
    expect(mock.emit).toHaveBeenCalledWith(expect.objectContaining({ userId: "owner", only: ["in_app"] }))
    mock.last.mockResolvedValue({ relatedObjectId: "other", createdAt: now })
    expect(await scanReviews(now)).toEqual({ checked: 1, written: 0, failed: 0 })
    expect(mock.emit).toHaveBeenCalledTimes(1)
})
it("checks the live look-ahead, consent, entitlement and completion before sending", async () => {
    const view = await mock.overview()
    view.records[0].details.lead = 7
    view.records[1].details.date = "2026-05-09"
    expect((await checkReview("owner", now)).status).toBe("nothingDue")
    view.records[1].details.date = "2026-05-08"
    expect((await checkReview("owner", now)).status).toBe("checkComplete")
    setup("off")
    expect((await checkReview("owner", now)).status).toBe("monitorOff")
    setup("weekly", false, true)
    expect((await checkReview("owner", now)).status).toBe("nothingDue")
    setup("daily").monitor = false
    expect((await checkReview("owner", now)).status).toBe("monitorOff")
    expect(mock.emit).toHaveBeenCalledTimes(1)
})
it("distinguishes deduplication from a dispatcher failure and counts failed scans", async () => {
    mock.emit.mockResolvedValueOnce({ written: 0, failed: [], deduped: true })
    expect((await checkReview("owner", now)).status).toBe("noRepeat")
    mock.emit.mockResolvedValue({ written: 0, failed: [], deduped: false })
    expect(await scanReviews(now)).toEqual({ checked: 1, written: 0, failed: 1 })
})
