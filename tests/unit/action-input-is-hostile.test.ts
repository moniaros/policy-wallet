// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Security scan 2026-12-22. A server action takes whatever its caller sends, not
 * what its screen sends: an object where an id belongs, one id five thousand
 * times, markup for a name.
 */
const m = vi.hoisted(() => ({
    policyFind: vi.fn(), runFind: vi.fn(), renewalFind: vi.fn(), renewalUpdate: vi.fn(), userUpdate: vi.fn(), threadFind: vi.fn(), opportunity: vi.fn(),
    message: vi.fn(), notify: vi.fn(),
}))
const me = { id: "u1", email: "me@example.gr", roles: "policyholder,agent" }
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn(async () => ({ dbUser: me })), getAuthenticatedUser: vi.fn(async () => ({ dbUser: me })) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock("@/lib/notifications", () => ({ sendNotification: m.notify, notifyCounterparty: vi.fn() }))
vi.mock("@/lib/subscription-entitlements", async (original) => ({ ...(await original<object>()), canAgentUseFeature: vi.fn(async () => true) }))
vi.mock("@/lib/agent/renewal-access", () => ({ visibleRenewalPolicies: vi.fn(async () => ({})) }))
vi.mock("@/lib/db", () => ({
    db: {
        policy: { findFirst: m.policyFind }, policyAnalysisRun: { findFirst: m.runFind }, policyRenewal: { findMany: m.renewalFind, update: m.renewalUpdate },
        user: { update: m.userUpdate }, opportunity: { findUnique: m.opportunity },
        collaborationThread: { findFirst: m.threadFind, create: vi.fn(async () => ({ id: "own-thread" })) },
        collaborationMessage: { create: m.message },
    },
}))
for (const name of ["AUTH_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "DATABASE_URL"]) vi.stubEnv(name, process.env[name] || "https://unit.test")

beforeEach(() => {
    vi.clearAllMocks()
    m.notify.mockResolvedValue({ deduped: false })
})

describe("ids are strings, not query operators", () => {
    it("the onboarding poll refuses an operator before it reaches the database", async () => {
        const { getOnboardingAnalysisStatus } = await import("@/app/onboarding/actions")
        const res = await getOnboardingAnalysisStatus({ in: ["mine", "theirs"] } as never, { not: "" } as never)
        expect(res).toEqual({ success: false, status: "failed" })
        expect(m.policyFind).not.toHaveBeenCalled()
    })
})

describe("renewal reminders", () => {
    const renewal = { id: "r1", policyEndDate: new Date("2027-01-10"), policy: { id: "p1", policyNumber: "1", insurerName: "X", owner: { id: "c1", preferredLanguage: "el" } } }

    it("sends one per renewal however often its id is repeated, and one a day", async () => {
        m.renewalFind.mockImplementation(async ({ where }) => where.id.in.map((id: string) => ({ ...renewal, id })))
        const { sendBatchRenewalReminder } = await import("@/app/(protected)/renewals/actions")
        expect(await sendBatchRenewalReminder(Array(5000).fill("r1"))).toMatchObject({ success: true, sent: 1 })
        expect(m.notify).toHaveBeenCalledOnce()
        expect(m.notify.mock.calls[0][0].dedupeKey).toMatch(/^renewal-reminder:r1:\d{4}-\d{2}-\d{2}$/)

        m.notify.mockResolvedValue({ deduped: true })
        expect(await sendBatchRenewalReminder(["r1"])).toMatchObject({ sent: 0, skipped: 1 })
        // Only a reminder that went out is recorded on the renewal.
        expect(m.renewalUpdate).toHaveBeenCalledOnce()
    })
})

describe("profile fields", () => {
    it("refuses a name that is not a name-sized string", async () => {
        const { updateProfile } = await import("@/app/(protected)/account/actions")
        expect(await updateProfile({ name: "x".repeat(201) })).toEqual({ error: "VALIDATION_ERROR" })
        expect(await updateProfile({ name: { set: "x" } as never })).toEqual({ error: "VALIDATION_ERROR" })
        expect(m.userUpdate).not.toHaveBeenCalled()
        expect(await updateProfile({ name: " Μαρία Παπαδοπούλου " })).toEqual({ success: true })
        expect(m.userUpdate.mock.calls[0][0].data).toEqual({ name: "Μαρία Παπαδοπούλου" })
    })
})

describe("an advisor's private notes", () => {
    it("go only to a thread of the opportunity's own relationship", async () => {
        m.opportunity.mockResolvedValue({ relationshipId: "own-rel", policyId: null, relationship: { agentUserId: "u1" } })
        m.threadFind.mockResolvedValue(null)
        const { logOpportunityNote } = await import("@/app/(protected)/agent/actions")
        expect(await logOpportunityNote("opp-1", "private")).toEqual({ success: true })
        expect(m.threadFind.mock.calls[0][0].where).toEqual({ linkedOpportunityId: "opp-1", relationshipId: "own-rel" })
        expect(m.message.mock.calls[0][0].data.threadId).toBe("own-thread")
    })
})

describe("signing out", () => {
    it("takes unsent questionnaire answers off the device, and nothing else", async () => {
        const { clearDeviceCopies, QUESTIONNAIRE_DRAFT_PREFIX } = await import("@/lib/wallet/offline-cache")
        localStorage.setItem(`${QUESTIONNAIRE_DRAFT_PREFIX}q1`, "{}")
        localStorage.setItem("wallet_view_mode", "list")
        await clearDeviceCopies()
        expect(Object.keys(localStorage)).toEqual(["wallet_view_mode"])
    })
})
