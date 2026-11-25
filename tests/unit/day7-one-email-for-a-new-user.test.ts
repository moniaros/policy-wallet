/**
 * A new user who never came back gets ONE email on day 7, not two —
 * journeys audit 2026-11-25, B10.
 *
 * The drip's day-7 email (09:00, accounts created 7–8 days ago) and the churn
 * job's day-7 email (11:00, inactive 6–8 days) selected the same person: for
 * someone who never returned, «created 7 days ago» and «inactive 7 days» are
 * the same fact. The drip owns a new account's first two weeks
 * (`CHURN_MIN_ACCOUNT_AGE_DAYS`), so churn now skips accounts inside it.
 *
 * Exercised through the real job with a db mock that APPLIES the job's own
 * `where` to a fixture population, so the assertion is about who is selected,
 * not about the shape of a query.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date("2026-11-25T11:00:00Z")

type FixtureUser = { id: string; email: string; name: string; preferredLanguage: string; roles: string; createdAt: Date; lastActiveAt: Date }

const population = vi.hoisted(() => ({ users: [] as any[] }))

const inRange = (value: Date, range: { gte?: Date; lte?: Date; lt?: Date } | undefined) =>
    !range ||
    ((!range.gte || value >= range.gte) && (!range.lte || value <= range.lte) && (!range.lt || value < range.lt))

vi.mock("@/lib/db", () => ({
    db: {
        user: {
            findMany: vi.fn(async ({ where }: any) =>
                population.users.filter(
                    (u: any) =>
                        inRange(u.lastActiveAt, where.lastActiveAt) &&
                        inRange(u.createdAt, where.createdAt) &&
                        (!where.roles?.not || u.roles !== where.roles.not)
                )
            ),
        },
        policy: { findMany: vi.fn(async () => []) },
        notificationEvent: { findFirst: vi.fn(async () => null) },
    },
}))
const emit = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ delivered: ["email"], failed: [] })))
vi.mock("@/lib/notifications/dispatch", () => ({
    emit: (...a: unknown[]) => emit(...a),
    isChannelSuppressed: vi.fn(async () => false),
}))
vi.mock("@/lib/gaps/gap-rows", () => ({ countLiveGapRows: vi.fn(async () => 0) }))
vi.mock("@/lib/services/engagement-scoring", () => ({ calculateEngagementScore: vi.fn() }))

import { CHURN_MIN_ACCOUNT_AGE_DAYS, runChurnPreventionJob } from "@/lib/services/churn-prevention.service"

const user = (id: string, createdDaysAgo: number, inactiveDays: number): FixtureUser => ({
    id,
    email: `${id}@example.com`,
    name: id,
    preferredLanguage: "el",
    roles: "policyholder",
    createdAt: new Date(NOW.getTime() - createdDaysAgo * DAY),
    lastActiveAt: new Date(NOW.getTime() - inactiveDays * DAY),
})

describe("day 7: the drip wins, churn waits (B10)", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(NOW)
        emit.mockClear()
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it("a user who signed up 7 days ago and never came back gets no churn email", async () => {
        population.users = [user("new", 7, 7)]
        const summary = await runChurnPreventionJob()
        expect(summary.day7Sent).toBe(0)
        expect(emit).not.toHaveBeenCalled()

    })

    it("control: an older account that went quiet 7 days ago still gets churn's day-7 email", async () => {
        population.users = [user("old", 60, 7)]
        const summary = await runChurnPreventionJob()
        expect(summary.day7Sent).toBe(1)
        expect(emit).toHaveBeenCalledTimes(1)

    })

    it("churn picks the person up after the drip's window, at its day-14 tier", async () => {
        population.users = [user("two-weeks", CHURN_MIN_ACCOUNT_AGE_DAYS, 14)]
        const summary = await runChurnPreventionJob()
        expect(summary.day14Sent).toBe(1)

    })

    it("the drip's last email (day 7, created 7–8 days ago) sits inside churn's exclusion window", async () => {
        const { readFileSync } = await import("node:fs")
        const drip = readFileSync("lib/services/engagement-drip.service.ts", "utf-8")
        // The drip's oldest audience is 8 days; churn waits until 14.
        expect(drip).toMatch(/eightDaysAgo = new Date\(now\.getTime\(\) - 8 \* 24 \* 60 \* 60 \* 1000\)/)
        expect(CHURN_MIN_ACCOUNT_AGE_DAYS).toBeGreaterThan(8)

    })
})
