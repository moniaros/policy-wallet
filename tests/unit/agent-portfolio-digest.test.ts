import { describe, expect, it, vi, beforeEach } from "vitest"
import { runAgentDigest } from "@/lib/services/agent-portfolio-digest"

const mocks = vi.hoisted(() => ({
    findMany: vi.fn(), emit: vi.fn(), isChannelSuppressed: vi.fn(), loadPortfolio: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: { user: { findMany: mocks.findMany } } }))
vi.mock("@/lib/notifications/dispatch", () => mocks)
vi.mock("@/lib/agent/portfolio-data", () => mocks)
const now = new Date("2026-12-14")
const since = new Date("2026-10-15")
const agent = { id: "a", roles: "agent", preferredLanguage: "el", email: "agent@example.org" }
beforeEach(() => {
    vi.clearAllMocks()
    mocks.findMany.mockResolvedValue([agent])
    mocks.isChannelSuppressed.mockResolvedValue(false)
    mocks.emit.mockResolvedValue({ delivered: ["email"], failed: [] })
    mocks.loadPortfolio.mockResolvedValue({ summary: { due: 4, urgent: 2, missing: 0, followUps: 1 }, book: [{ policyNumber: "PRIVATE" }] })
})
describe("weekly agent portfolio delivery", () => {
    it("uses the existing email preference, a separate weekly key and aggregate counts only", async () => {
        expect(await runAgentDigest(now, "week", since)).toEqual({ emailsSent: 1, skipped: 0, errors: 0 })
        expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ emailVerified: { not: null }, lastActiveAt: { gte: since } })
        expect(mocks.isChannelSuppressed).toHaveBeenCalledWith("a", "weekly_digest", "email")
        const payload = mocks.emit.mock.calls[0][0]
        expect(payload).toMatchObject({ userId: "a", event: "weekly_digest", only: ["email"], dedupeKey: "agent_portfolio:week" })
        expect(payload.content.email.html).toContain("/renewals/review")
        expect(payload.content.email.html).toContain("/account/notifications")
        expect(JSON.stringify(payload)).not.toContain("PRIVATE")
    })
    it("skips suppressed, synthetic and empty accounts", async () => {
        mocks.findMany.mockResolvedValue([agent, { ...agent, email: "a@phone.policywallet.local" }, agent])
        mocks.isChannelSuppressed.mockResolvedValueOnce(true)
        mocks.loadPortfolio.mockResolvedValue({ summary: { due: 0, urgent: 0, missing: 0, followUps: 0 } })
        expect((await runAgentDigest(now, "week", since)).skipped).toBe(3)
        expect(mocks.emit).not.toHaveBeenCalled()
    })
})
