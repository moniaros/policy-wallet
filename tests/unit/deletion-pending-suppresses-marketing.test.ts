/**
 * A person who asked to delete their account receives nothing that is not
 * transactional — journeys audit 2026-11-25, A15.
 *
 * `deleteAccount` only opens a request for review. Nothing on the send path
 * knew, so the churn job (which targets exactly the newly inactive), the drip
 * and the weekly digest kept sending «we miss you» to someone who had asked to
 * be erased. The rule now lives in lib/notifications/deletion-pending.ts and
 * is DERIVED from the open request, so withdrawing it restores the person's own
 * settings untouched.
 *
 * Asserted by OUTCOME, like cadence-controls.test.ts: the skip reason on the
 * row and the transport that was (or was not) invoked — each suppression case
 * has a control twin proving the identical emission does go out without the
 * request. Plus a wiring guard: every caller of the transport entry point
 * (`deliver(`, enumerated from lib/) consults the deletion state, directly or
 * through `cadenceSkipForStoredRow`. Probe:
 * tests/fixtures/guard-probes/deliver-without-deletion-check.ts.txt.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const { dbMock, sendEmail } = await vi.hoisted(async () => ({
    dbMock: (await import("../helpers/notification-db-mock")).notificationDbMock(),
    sendEmail: vi.fn(async () => ({ success: true })),
}))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/email/email-service", () => ({ sendEmail }))
vi.mock("@/lib/push/web-push", () => ({ sendWebPush: vi.fn(async () => ({ ok: true })) }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))

import { emit, isChannelSuppressed } from "@/lib/notifications/dispatch"
import { runNotificationRetrySweep } from "@/lib/notifications/retry"
import { OPEN_DELETION_REQUEST_STATUSES, SKIP_DELETION_PENDING } from "@/lib/notifications/deletion-pending"

const rows = () => dbMock.notificationEvent.create.mock.calls.map((c: any[]) => c[0].data)

const openRequest = () => dbMock.deletionRequest.findFirst.mockResolvedValue({ id: "del-1" })

const churn = () =>
    emit({
        event: "churn_prevention",
        userId: "u1",
        title: { el: "Σας περιμένουμε", en: "We miss you" },
        message: { el: "Σας στείλαμε ένα email.", en: "We sent you an email." },
        dedupeKey: "churn:day7:2026-11-25",
    })

describe("an open deletion request withholds every non-transactional send", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        dbMock.notificationEvent.findFirst.mockResolvedValue(null as never)
        dbMock.deletionRequest.findFirst.mockResolvedValue(null)
    })

    it("control: without a request, the churn email goes out", async () => {
        await churn()
        expect(sendEmail).toHaveBeenCalledTimes(1)
        expect(rows().every((r: any) => r.skipReason !== SKIP_DELETION_PENDING)).toBe(true)
    })

    it("with an open request, churn is skipped on every channel and recorded as deletion_pending", async () => {
        openRequest()
        const result = await churn()
        expect(sendEmail).not.toHaveBeenCalled()
        expect(result.delivered).toEqual([])
        expect(rows().length).toBeGreaterThan(0)
        for (const row of rows()) {
            expect(row.status).toBe("skipped")
            expect(row.skipReason).toBe(SKIP_DELETION_PENDING)
        }
        // It asked about OPEN requests only — a rejected or completed one does not count.
        const where = (dbMock.deletionRequest.findFirst.mock.calls[0]?.[0] as any)?.where
        expect(where).toMatchObject({ userId: "u1", status: { in: [...OPEN_DELETION_REQUEST_STATUSES] } })
    })

    it("the drip and the digest are withheld the same way", async () => {
        openRequest()
        for (const event of ["engagement_day7", "weekly_digest"]) {
            await emit({ event, userId: "u1", title: { el: "Τ", en: "T" }, message: { el: "Μ", en: "M" } })
        }
        expect(sendEmail).not.toHaveBeenCalled()
        expect(rows().every((r: any) => r.skipReason === SKIP_DELETION_PENDING)).toBe(true)
    })

    it("a transactional event still reaches them — they are a customer until the erasure runs", async () => {
        openRequest()
        await emit({
            event: "payment_failed",
            userId: "u1",
            title: { el: "Η πληρωμή απέτυχε", en: "Payment failed" },
            message: { el: "Ενημερώστε την κάρτα σας.", en: "Update your card." },
        })
        expect(sendEmail).toHaveBeenCalledTimes(1)
        expect(rows().every((r: any) => r.skipReason !== SKIP_DELETION_PENDING)).toBe(true)
    })

    it("a deferred send is not queued for later: «later» is not what «delete my account» means", async () => {
        openRequest()
        await emit({
            event: "weekly_digest",
            userId: "u1",
            title: { el: "Τ", en: "T" },
            message: { el: "Μ", en: "M" },
            scheduledFor: new Date(Date.now() + 3_600_000),
        })
        for (const row of rows()) {
            expect(row.status).toBe("skipped")
            expect(row.scheduledFor).toBeNull()
        }
    })

    it("the batch jobs' pre-filter says suppressed, so churn/drip/digest skip the person before gathering data", async () => {
        expect(await isChannelSuppressed("u1", "churn_prevention", "email")).toBe(false)
        openRequest()
        expect(await isChannelSuppressed("u1", "churn_prevention", "email")).toBe(true)
        expect(await isChannelSuppressed("u1", "engagement_day7", "email")).toBe(true)
        expect(await isChannelSuppressed("u1", "payment_failed", "email")).toBe(false)
    })

    it("an unreadable request table fails open (deliver), like the cadence gate", async () => {
        dbMock.deletionRequest.findFirst.mockRejectedValue(new Error("db down"))
        await churn()
        expect(sendEmail).toHaveBeenCalledTimes(1)
    })

    it("a row queued BEFORE the request is not delivered by the sweep after it", async () => {
        openRequest()
        const queued = {
            id: "n1",
            userId: "u1",
            eventType: "weekly_digest",
            channel: "email",
            status: "queued",
            scheduledFor: new Date(Date.now() - 60_000),
            title: "Η εβδομάδα σας",
            message: "Σύνοψη",
            attempts: 0,
            relatedObjectType: null,
            relatedObjectId: null,
        }
        dbMock.notificationEvent.findMany.mockImplementation(async (args: any) =>
            args?.where?.status === "queued" ? [queued] : []
        )
        await runNotificationRetrySweep()
        expect(sendEmail).not.toHaveBeenCalled()
        const update = (dbMock.notificationEvent.update.mock.calls as unknown as any[][]).find((c) => c[0].where.id === "n1")
        expect(update?.[0]?.data).toMatchObject({ status: "skipped", skipReason: SKIP_DELETION_PENDING })
        dbMock.notificationEvent.findMany.mockImplementation(async () => [])
    })
})

// ── Wiring guard: every transport entry consults the deletion state ─────────

function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p, out)
        else if (/\.tsx?$/.test(name)) out.push(p)
    }
    return out
}

function strip(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1")
}

/** Calls the transport entry point without asking whether a deletion request is open. */
export function deliversBlind(src: string): boolean {
    const code = strip(src)
    if (!/\bdeliver\(/.test(code)) return false
    return !/\bhasOpenDeletionRequest\(|\bcadenceSkipForStoredRow\(/.test(code)
}

describe("guard: no send path skips the deletion check", () => {
    const callers = walk("lib").filter((f) => f !== "lib/notifications/channels/index.ts" && /\bdeliver\(/.test(strip(readFileSync(f, "utf-8"))))

    it("enumerates the deliver() callers from the filesystem", () => {
        expect(callers.length).toBeGreaterThanOrEqual(2)
    })

    it("every caller consults hasOpenDeletionRequest, directly or through cadenceSkipForStoredRow", () => {
        expect(callers.filter((f) => deliversBlind(readFileSync(f, "utf-8")))).toEqual([])
        // …and the sweep's helper really asks.
        expect(strip(readFileSync("lib/notifications/cadence.ts", "utf-8"))).toMatch(/\bhasOpenDeletionRequest\(/)
        // …and the batch jobs' pre-filter does too.
        const dispatch = strip(readFileSync("lib/notifications/dispatch.ts", "utf-8"))
        const prefilter = dispatch.slice(dispatch.indexOf("export async function isChannelSuppressed"))
        expect(prefilter.slice(0, 800)).toMatch(/\bhasOpenDeletionRequest\(/)
    })

    it("probe: a sender that delivers without asking is flagged", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/deliver-without-deletion-check.ts.txt", "utf-8")
        expect(deliversBlind(probe)).toBe(true)
        expect(deliversBlind("// deliver(channel, x)\nexport const y = 1")).toBe(false)
    })
})
