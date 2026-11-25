import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"

/**
 * The read-path self-heal (journeys audit 2026-11-25, B13): the home and
 * /wallet both reap the caller's OWN dead runs, through one helper, so a run
 * whose executor a platform timeout killed stops reading «αναλύεται» on the
 * page the person actually lands on — not only after the daily cron.
 */

const { findMany, reapStaleRuns } = vi.hoisted(() => ({
    findMany: vi.fn(),
    reapStaleRuns: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: { policy: { findMany } } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({
    PolicyAnalysisOrchestratorService: class {
        reapStaleRuns = reapStaleRuns
    },
}))

import { OWN_STALE_RUN_GRACE_MS, reapOwnStaleRuns } from "@/lib/services/analysis/reap-own-stale-runs"

beforeEach(() => {
    vi.clearAllMocks()
    reapStaleRuns.mockResolvedValue({ staleCandidates: 1, reaped: 1, discarded: 0 })
})

describe("reapOwnStaleRuns", () => {
    it("reaps only the caller's own analysing policies, bounded, with the grace the wallet always used", async () => {
        findMany.mockResolvedValueOnce([{ id: "p1" }, { id: "p2" }])
        expect(await reapOwnStaleRuns("u1")).toBe(1)
        expect(findMany).toHaveBeenCalledWith({
            where: { ownerUserId: "u1", status: "analyzing" },
            select: { id: true },
            take: 20,
        })
        expect(reapStaleRuns).toHaveBeenCalledWith({ graceMs: OWN_STALE_RUN_GRACE_MS, limit: 5, policyIds: ["p1", "p2"] })
        expect(OWN_STALE_RUN_GRACE_MS).toBe(2 * 60 * 1000)
    })

    it("a caller's id list is intersected with what the caller owns, never trusted", async () => {
        findMany.mockResolvedValueOnce([{ id: "p1" }])
        await reapOwnStaleRuns("u1", ["p1", "someone-elses"])
        expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { ownerUserId: "u1", status: "analyzing", id: { in: ["p1", "someone-elses"] } } })
        )
        expect(reapStaleRuns).toHaveBeenCalledWith(expect.objectContaining({ policyIds: ["p1"] }))
    })

    it("nothing analysing: one query and no reap", async () => {
        findMany.mockResolvedValueOnce([])
        expect(await reapOwnStaleRuns("u1")).toBe(0)
        expect(reapStaleRuns).not.toHaveBeenCalled()
        expect(await reapOwnStaleRuns("u1", [])).toBe(0)
        expect(findMany).toHaveBeenCalledTimes(1)
    })

    it("never throws: a reap hiccup must not break the page that called it", async () => {
        findMany.mockResolvedValueOnce([{ id: "p1" }])
        reapStaleRuns.mockRejectedValueOnce(new Error("db down"))
        await expect(reapOwnStaleRuns("u1")).resolves.toBe(0)
        findMany.mockRejectedValueOnce(new Error("db down"))
        await expect(reapOwnStaleRuns("u1")).resolves.toBe(0)
    })
})

describe("the read paths that render «αναλύεται» for the caller's own policies reap through it", () => {
    it("the home reaps before its reads; /wallet hands it the ids it loaded", () => {
        const home = readFileSync("app/(protected)/dashboard/PolicyholderHome.tsx", "utf8")
        const reap = home.indexOf("await reapOwnStaleRuns(dbUser.id)")
        expect(reap).toBeGreaterThan(-1)
        expect(reap).toBeLessThan(home.indexOf("await Promise.all(["))
        const wallet = readFileSync("app/(protected)/wallet/page.tsx", "utf8")
        expect(wallet).toMatch(/reapOwnStaleRuns\(dbUser\.id, analyzingIds\)/)
        // One helper: neither page instantiates the orchestrator to reap on its own.
        for (const src of [home, wallet]) expect(src).not.toMatch(/\.reapStaleRuns\(/)
    })
})
