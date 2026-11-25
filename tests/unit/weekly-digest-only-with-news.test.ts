/**
 * The weekly digest is sent only to verified, active policyholders, and only
 * when there is something to say (platform-costs B7).
 *
 * It went to every policyholder (take: 5000), verified or not, active or not,
 * even with no renewal, no new finding and no unread message — ~80% of all
 * email, and the Monday burst alone pushed Brevo onto a paid tier at ~300
 * users.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const userFindMany = vi.fn(async (..._a: any[]) => [{ id: "u1", name: "Owner", email: "o@b.gr", preferredLanguage: "el" }])
const unread = vi.hoisted(() => ({ count: 0 }))
vi.mock("@/lib/db", () => ({
    db: {
        notificationEvent: {
            findFirst: vi.fn(async () => null),
            count: vi.fn(async () => unread.count),
        },
        user: { findMany: (...a: any[]) => userFindMany(...a) },
        policy: { findMany: vi.fn(async () => []) },
        gapInstance: { findMany: vi.fn(async () => []) },
        policyholderProfile: { findUnique: vi.fn(async () => null) },
    },
}))
const emit = vi.fn(async (..._a: unknown[]) => ({ delivered: ["email"], failed: [] }))
vi.mock("@/lib/notifications/dispatch", () => ({
    emit: (...a: unknown[]) => emit(...a),
    isChannelSuppressed: vi.fn(async () => false),
}))
vi.mock("@/lib/email/templates/weekly-digest", () => ({ getWeeklyDigestEmail: vi.fn(() => ({ subject: "s", html: "h" })) }))
vi.mock("@/lib/services/gap-engine/recommendation-generator", () => ({ getActiveRecommendations: vi.fn(async () => []) }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))

import { runWeeklyDigestJob, digestHasNews, DIGEST_ACTIVE_WITHIN_MS } from "@/lib/services/weekly-digest.service"

beforeEach(() => {
    vi.clearAllMocks()
    unread.count = 0
    vi.useFakeTimers()
    // A Monday in Athens (the job no-ops on other days).
    vi.setSystemTime(new Date("2026-07-20T08:00:00+03:00"))
})
afterEach(() => vi.useRealTimers())

describe("who gets the weekly digest", () => {
    it("the audience query requires a verified address and activity within 60 days", async () => {
        await runWeeklyDigestJob()
        const where = userFindMany.mock.calls[0]![0].where
        expect(where.emailVerified).toEqual({ not: null })
        expect(where.lastActiveAt.gte.getTime()).toBe(Date.now() - DIGEST_ACTIVE_WITHIN_MS)
        expect(DIGEST_ACTIVE_WITHIN_MS).toBe(60 * 24 * 60 * 60 * 1000)
    })

    it("nothing to report: no email, counted as skipped", async () => {
        const summary = await runWeeklyDigestJob()
        expect(emit).not.toHaveBeenCalled()
        expect(summary).toEqual({ emailsSent: 0, skipped: 1, errors: 0 })
    })

    it("an unread message is news: the digest goes out", async () => {
        unread.count = 2
        const summary = await runWeeklyDigestJob()
        expect(emit).toHaveBeenCalledTimes(1)
        expect(summary.emailsSent).toBe(1)
    })

    it("open findings alone are not news; a renewal, a new finding or a message is", () => {
        expect(digestHasNews({ renewals: 0, newGaps: 0, unreadMessages: 0 })).toBe(false)
        expect(digestHasNews({ renewals: 1, newGaps: 0, unreadMessages: 0 })).toBe(true)
        expect(digestHasNews({ renewals: 0, newGaps: 1, unreadMessages: 0 })).toBe(true)
        expect(digestHasNews({ renewals: 0, newGaps: 0, unreadMessages: 1 })).toBe(true)
    })
})
