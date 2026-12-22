import { beforeEach, expect, it, vi } from "vitest"
import { access, kinds } from "@/lib/review/rules"
import { DEFAULT_ENTITLEMENT_LIMITS } from "@/lib/pricing/plan-defaults"
const mocks = vi.hoisted(() => ({
    rateLimit: vi.fn(),
    schedule: vi.fn(),
    checkReview: vi.fn(),
    rights: vi.fn(),
    overview: vi.fn(),
    received: vi.fn(),
    targets: vi.fn(),
    lookup: vi.fn(),
    update: vi.fn(),
    transaction: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUser: async () => ({ dbUser: { id: "owner" } }) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }))
vi.mock("@/lib/review/monitor", () => ({ checkReview: mocks.checkReview }))
vi.mock("@/lib/db", () => ({
    db: {
        reviewEntry: { findFirst: mocks.lookup, updateMany: mocks.update },
        activityLog: { create: vi.fn() },
        jobSchedule: { findUnique: mocks.schedule },
        $transaction: mocks.transaction,
    },
}))
vi.mock("@/lib/review/service", () => ({
    rights: mocks.rights,
    overview: mocks.overview,
    selectEntry: {},
    currentUse: () => undefined,
}))
vi.mock("@/lib/review/permissions", () => ({ received: mocks.received, targets: mocks.targets }))
vi.mock("@/lib/review/metrics", () => ({ metric: vi.fn() }))
import { saveReview, downloadRecord } from "@/app/(protected)/review/actions"
const as = (tier: "plus" | "pro" | "free") =>
    mocks.rights.mockResolvedValue(
        access({ tier, limits: DEFAULT_ENTITLEMENT_LIMITS[tier], isPaid: tier !== "free" }),
    )
beforeEach(() => {
    vi.resetAllMocks()
    as("pro")
    mocks.overview.mockResolvedValue({ active: [{ id: "mine", end: "2030-01-01", currency: "EUR" }], records: [] })
    mocks.lookup.mockResolvedValue(null)
    mocks.received.mockResolvedValue([])
    mocks.targets.mockResolvedValue([])
})
async function submit(patch: Record<string, string>) {
    const f = new FormData()
    for (const [key, value] of Object.entries({
        policyId: "mine",
        date: "2025-01-01",
        token: "f".repeat(36),
        consent: "on",
        note: "test",
        ...patch,
    }))
        f.set(key, value)
    const result = await saveReview("", f)
    expect(mocks.transaction).not.toHaveBeenCalled()
    return result
}
it("rejects all direct write kinds on Free before loading any policies", async () => {
    as("free")
    for (const kind of kinds) expect(await submit({ kind })).toBe("denied")
    expect(mocks.overview).not.toHaveBeenCalled()
})
it("checks actual ownership and rejects another policy or obsolete dated term", async () => {
    const paid = { kind: "paid", currency: "EUR", cents: "12", end: "2030-01-01" }
    expect(await submit({ ...paid, policyId: "other", userId: "other" })).toBe("denied")
    expect(await submit({ ...paid, end: "2029-01-01" })).toBe("stale")
    expect(await submit({ ...paid, currency: "GBP" })).toBe("invalid")
    expect(await submit({ ...paid, id: "foreign" })).toBe("denied")
    expect(mocks.overview).toHaveBeenCalledWith("owner",expect.any(Date),false)
})
it("rejects cross-household member and grant ids", async () => {
    const c = { kind: "calendar", title: "Test" }
    expect(await submit({ ...c, memberId: "outsider" })).toBe("denied")
    expect(await submit({ ...c, grant: "invalid" })).toBe("denied")
    expect(await submit({ kind: "packet", topic: "renewal", grant: "invalid" })).toBe("denied")
    as("plus")
    expect(await submit(c)).toBe("denied")
    expect(
        await submit({ kind: "claim", location: "test", incident: "motor", stage: "draft", due: "2090-01-01" }),
    ).toBe("denied")
})
it("rejects revoked files, replies and non-owner administration", async () => {
    expect(await downloadRecord("foreign")).toBeNull()
    expect(mocks.lookup).toHaveBeenCalledTimes(1)
    expect(mocks.received).toHaveBeenCalledWith("owner", "packet", "foreign")
    for (const action of ["reply", "complete", "remove", "revoke"])
        expect(await submit({ action, id: "foreign", reply: "yes" })).toBe("denied")
})

it("limits manual checks to the signed-in owner and honours the job pause", async () => {
    const input = { action: "checkNow", userId: "other", email: "on" }
    mocks.rateLimit.mockResolvedValueOnce({ success: false }).mockResolvedValue({ success: true })
    expect(await submit(input)).toBe("checkLimited")
    expect(mocks.schedule).not.toHaveBeenCalled()
    mocks.schedule.mockResolvedValueOnce({ enabled: false }).mockResolvedValue({ enabled: true })
    expect(await submit(input)).toBe("checkFailed")
    expect(mocks.checkReview).not.toHaveBeenCalled()
    mocks.checkReview.mockResolvedValue({ status: "checkComplete" })
    expect(await submit(input)).toBe("checkComplete")
    expect(mocks.rateLimit).toHaveBeenCalledWith("review-check:owner", 6, 60000)
    expect(mocks.checkReview).toHaveBeenCalledExactlyOnceWith("owner")
    expect(mocks.transaction).not.toHaveBeenCalled()
})

it("rejects impossible dates and unrecognised channels in the case log", async () => {
    const c = {
        kind: "claim",
        location: "test",
        incident: "motor",
        stage: "draft",
        contactSummary: "Responded",
        channel: "meeting",
        contactDate: "2025-01-02",
    }
    for (const patch of [{ contactDate: "2024-12-31" }, { contactDate: "2090-01-01" }, { channel: "submitted" }]) {
        expect(await submit({ ...c, ...patch })).toBe("invalid")
    }
})

it("an advisor's reply keeps the owner's attachment marker", async () => {
    const updatedAt = new Date("2026-12-01T10:00:00Z")
    // What `received()` returns has been through the schema, which strips `file`.
    mocks.received.mockResolvedValue([{ id: "p", updatedAt, details: { kind: "packet", topic: "renewal", note: "n" } }])
    mocks.lookup.mockResolvedValue({ details: { kind: "packet", topic: "renewal", note: "n", file: "pdf" } })
    mocks.update.mockResolvedValue({ count: 1 })
    expect(
        await submit({ action: "reply", id: "p", reply: "Seen", progress: "finished", version: updatedAt.toISOString() }),
    ).toBe("saved")
    expect(mocks.update.mock.calls[0][0].data.details).toMatchObject({ file: "pdf", reply: "Seen", progress: "finished" })
})

it("the owner can still download evidence whose policy an agent deleted", async () => {
    mocks.lookup.mockResolvedValueOnce({ id: "mine" }).mockResolvedValueOnce({ attachment: Buffer.from("%PDF-1.7") })
    expect(await downloadRecord("mine")).toMatchObject({ ext: "pdf" })
    const where = mocks.lookup.mock.calls[1][0].where
    expect(where.userId).toBe("owner")
    expect(where.OR).toContainEqual({ policyId: null })
})
