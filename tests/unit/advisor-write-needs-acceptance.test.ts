import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * An advisor writes into a real person's wallet only after that person
 * ACCEPTED them (journeys audit 2026-11-25, A12).
 *
 * The shapes the product writes: `addCustomer` (customer.service.ts) creates a
 * `pending_activation` relationship to ANY existing account by email — by
 * design "not consent from that person" — and `addPolicyForCustomer` accepted
 * any non-ended relationship, so an advisor the person never chose could fill
 * a free account's three slots; the person's own upload then hit the limit.
 *
 * Asserted:
 *   - pending + a person's account (claimed: lib/auth/account-claim.ts) →
 *     refused before any write, through addPolicyForCustomer AND
 *     addCustomerManually's first policy;
 *   - pending + an advisor-created placeholder nobody has claimed → still
 *     allowed for the advisor who created it (nobody to ask; the invite is how
 *     they accept), and for no other advisor (security review 2026-11-25, C3);
 *   - acceptance needs an address the app has seen proven (H1);
 *   - accepted (`active`) + a live account → allowed;
 *   - the owner's quota does not count policies written by an advisor they
 *     have not accepted;
 *   - the policyholder can accept a pending request (and only their own).
 */

vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn() }))
const resendVerificationEmail = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ success: true })))
vi.mock("@/app/auth/actions", () => ({ resendVerificationEmail }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
const mockCreateCustomer = vi.fn()
vi.mock("@/lib/services/customer.service", () => ({
    CustomerService: class {
        createCustomer(...args: unknown[]) { return mockCreateCustomer(...args) }
    },
}))
vi.mock("@/lib/services/customer-resolution.service", () => ({
    customerResolutionService: { resolveCustomerCandidates: vi.fn() },
}))
vi.mock("@/lib/services/ai/ai-service.factory", () => ({
    AIServiceFactory: {}, getAIService: vi.fn(() => ({ isAvailable: () => false })),
}))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: {} }))
vi.mock("@/lib/email/invite-emails", () => ({
    sendPolicyInviteEmail: vi.fn(async () => ({ success: true })),
    sendAiConsentRequestEmail: vi.fn(async () => ({ success: true })),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/server", () => ({ after: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: vi.fn(), emitToMany: vi.fn() }))
const announce = vi.hoisted(() => vi.fn())
vi.mock("@/lib/invites/redeem-invite", () => ({ announceRelationshipActivated: announce, applyInviteRedemption: vi.fn() }))

const resolveUserEntitlements = vi.hoisted(() => vi.fn())
vi.mock("@/lib/subscription-entitlements", () => ({
    canAgentAddCustomer: vi.fn(async () => ({ allowed: true })),
    canAgentAddPolicyForCustomer: vi.fn(async () => ({ allowed: true })),
    canAgentRunAnalysis: vi.fn(async () => ({ allowed: true })),
    resolveUserEntitlements: (...a: unknown[]) => resolveUserEntitlements(...a),
    ENTITLEMENT_LIMITS: { free: {} },
}))

const db = vi.hoisted(() => ({
    userFindUnique: vi.fn(),
    relFindFirst: vi.fn(),
    relFindMany: vi.fn(),
    relUpdate: vi.fn(),
    relUpdateMany: vi.fn(),
    consume: vi.fn(),
    policyFindFirst: vi.fn(),
    policyCount: vi.fn(),
    transaction: vi.fn(),
    queryRaw: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
    db: {
        user: { findUnique: (...a: unknown[]) => db.userFindUnique(...a), update: vi.fn() },
        invite: { updateMany: db.consume },
        customerRelationship: {
            findFirst: (...a: unknown[]) => db.relFindFirst(...a),
            findMany: (...a: unknown[]) => db.relFindMany(...a),
            update: (...a: unknown[]) => db.relUpdate(...a),
            updateMany: (...a: unknown[]) => db.relUpdateMany(...a),
        },
        policy: { findFirst: (...a: unknown[]) => db.policyFindFirst(...a), count: (...a: unknown[]) => db.policyCount(...a) },
        activityLog: { create: vi.fn() },
        $transaction: (...a: unknown[]) => db.transaction(...a),
        $queryRaw: (...a: unknown[]) => db.queryRaw(...a),
    },
}))

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { addCustomerManually, addPolicyForCustomer } from "@/app/(protected)/agent/actions"
import { acceptAdvisorRelationship } from "@/app/(protected)/agent/relationship-actions"
import { canUserAddPolicy } from "@/lib/subscription-limits"
import { notWrittenBy, unacceptedAdvisorIds } from "@/lib/policy-quota"

const AGENT = { dbUser: { id: "agent-1", roles: "agent", name: "Agent A", email: "a@x.gr", preferredLanguage: "el" } } as any
const CUSTOMER_SESSION = { dbUser: { id: "cust-1", roles: "policyholder", name: "Μαρία", email: "m@x.gr", emailVerified: new Date("2026-11-01"), preferredLanguage: "el" } } as any
const POLICY = {
    insurerName: "Allianz", policyNumber: "P-1", lineOfBusiness: "motor",
    startDate: "2026-01-01", endDate: "2027-01-01", premiumAmount: 500,
}
/** What createCustomer leaves for an address nobody has used: never claimed (lib/auth/account-claim.ts). */
const PLACEHOLDER = { id: "cust-1", termsVersionAccepted: null }
/** A person's account: every path that creates or claims one records the terms. */
const LIVE_ACCOUNT = { id: "cust-1", termsVersionAccepted: "GR-GA-2026.10.22" }

/**
 * customerRelationship.findFirst answers two reads: this advisor's own
 * relationship, and the row's FIRST relationship (isPlaceholderCreator, ordered
 * by createdAt), which names the advisor who created the placeholder.
 */
const relationships = (own: Record<string, unknown> | null, creator = "agent-1") =>
    db.relFindFirst.mockImplementation(async (args: any) =>
        args?.orderBy ? { agentUserId: creator, status: "pending_activation" } : own)
let txCreator = "agent-1"

const txPolicyCreate = vi.fn(async () => ({ id: "pol-1", policyNumber: "P-1" }))
let txUserRow: unknown = null

beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue(AGENT)
    db.queryRaw.mockResolvedValue([]) // password IS NULL — true of every Supabase-authenticated account
    db.policyFindFirst.mockResolvedValue(null)
    db.relUpdate.mockResolvedValue({})
    txUserRow = null
    txCreator = "agent-1"
    db.transaction.mockImplementation(async (fn: any) => Array.isArray(fn) ? Promise.all(fn) : fn({
        policy: { create: txPolicyCreate },
        accessGrant: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({})) },
        user: { findUnique: vi.fn(async () => txUserRow) },
        customerRelationship: { findFirst: vi.fn(async () => ({ agentUserId: txCreator, status: "pending_activation" })) },
    }))
    mockCreateCustomer.mockResolvedValue({ policyholderUserId: "cust-1" })
})

describe("addPolicyForCustomer needs the person's acceptance when there is a person", () => {
    it("pending relationship + a live account → RELATIONSHIP_NOT_ACCEPTED, nothing written", async () => {
        relationships({ id: "rel-1", status: "pending_activation" })
        db.userFindUnique.mockResolvedValue(LIVE_ACCOUNT)
        const res = await addPolicyForCustomer({ customerId: "cust-1", policy: POLICY })
        expect(res).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED" })
        expect(db.transaction).not.toHaveBeenCalled()
        expect(txPolicyCreate).not.toHaveBeenCalled()
    })

    it("a fresh account counts as live before its first page view (security review M5)", async () => {
        // The old heuristic needed a password, a verified address or a page
        // view; a person who signed up and stopped at the confirmation page had
        // none of the three and read as a placeholder.
        relationships({ id: "rel-1", status: "pending_activation" })
        db.userFindUnique.mockResolvedValue({ id: "cust-1", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: null, lastActiveAt: null })
        expect(await addPolicyForCustomer({ customerId: "cust-1", policy: POLICY })).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED" })
    })

    it("a placeholder takes policies only from the advisor who created it (security review C3)", async () => {
        relationships({ id: "rel-9", status: "pending_activation" }, "the-advisor-who-created-it")
        db.userFindUnique.mockResolvedValue(PLACEHOLDER)
        expect(await addPolicyForCustomer({ customerId: "cust-1", policy: POLICY })).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED" })
        expect(txPolicyCreate).not.toHaveBeenCalled()
    })

    it("control: pending + this advisor's own placeholder → still written", async () => {
        relationships({ id: "rel-1", status: "pending_activation" })
        db.userFindUnique.mockResolvedValue(PLACEHOLDER)
        await addPolicyForCustomer({ customerId: "cust-1", policy: POLICY })
        expect(txPolicyCreate).toHaveBeenCalledTimes(1)
    })

    it("control: an ACCEPTED relationship + a live account → written", async () => {
        relationships({ id: "rel-1", status: "active" })
        db.userFindUnique.mockResolvedValue(LIVE_ACCOUNT)
        await addPolicyForCustomer({ customerId: "cust-1", policy: POLICY })
        expect(txPolicyCreate).toHaveBeenCalledTimes(1)
    })
})

describe("addCustomerManually's first policy follows the same rule", () => {
    const INPUT = { name: "Nikos", surname: "Ioannou", email: "nikos@x.gr", phone: "6900000000", policy: POLICY }

    it("an existing live account: the request stands, the policy is not written", async () => {
        txUserRow = LIVE_ACCOUNT
        const res = await addCustomerManually(INPUT)
        expect(res).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED", customerId: "cust-1" })
        expect(txPolicyCreate).not.toHaveBeenCalled()
    })

    it("control: a placeholder is created with its first policy", async () => {
        txUserRow = PLACEHOLDER
        const res = await addCustomerManually(INPUT)
        expect(res).toMatchObject({ success: true, customerId: "cust-1", policyId: "pol-1" })
        expect(txPolicyCreate).toHaveBeenCalledTimes(1)
    })

    it("someone else's placeholder: the request stands, the policy is not written (security review C3)", async () => {
        txUserRow = PLACEHOLDER
        txCreator = "the-advisor-who-created-it"
        const res = await addCustomerManually(INPUT)
        expect(res).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED", customerId: "cust-1" })
        expect(txPolicyCreate).not.toHaveBeenCalled()
    })
})

describe("the owner's quota does not pay for an advisor they never accepted", () => {
    it("excludes writes by unaccepted advisors and keeps accepted ones — including after termination", async () => {
        db.relFindMany.mockResolvedValue([
            { agentUserId: "pending-adv", status: "pending_activation", activationStatus: "invited" },
            { agentUserId: "accepted-adv", status: "active", activationStatus: "activated" },
            { agentUserId: "shared-adv", status: "active", activationStatus: "active" },
            { agentUserId: "ended-after-accept", status: "terminated", activationStatus: "activated" },
            { agentUserId: "declined-adv", status: "terminated", activationStatus: "no_policies" },
        ])
        const unaccepted = await unacceptedAdvisorIds("cust-1")
        expect(unaccepted).toEqual(["pending-adv", "declined-adv"])
        expect(notWrittenBy(unaccepted)).toEqual({ createdByUserId: { notIn: ["pending-adv", "declined-adv"] } })
    })

    it("canUserAddPolicy applies it: three advisor rows + zero own rows is not a full free plan", async () => {
        resolveUserEntitlements.mockResolvedValue({ limits: { policies: 3 } })
        db.relFindMany.mockResolvedValue([{ agentUserId: "pending-adv", status: "pending_activation", activationStatus: "invited" }])
        db.policyCount.mockImplementation(async ({ where }: any) => (where.createdByUserId?.notIn?.includes("pending-adv") ? 0 : 3))
        expect(await canUserAddPolicy("cust-1")).toMatchObject({ allowed: true, current: 0, limit: 3 })
    })

    it("no relationships → the plain owner count", async () => {
        db.relFindMany.mockResolvedValue([])
        expect(notWrittenBy(await unacceptedAdvisorIds("cust-1"))).toEqual({})
    })
})

describe("the policyholder can accept a pending request", () => {
    it("accepts their own pending relationship: active + activated, both sides told", async () => {
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue(CUSTOMER_SESSION)
        db.relFindFirst.mockResolvedValue({ id: "rel-1", status: "pending_activation", agentUserId: "agent-1" })
        db.relUpdateMany.mockResolvedValue({ count: 1 })
        expect(await acceptAdvisorRelationship("rel-1")).toEqual({ success: true })
        expect(db.consume).toHaveBeenCalledWith({
            where: expect.objectContaining({
                inviterUserId: "agent-1", inviteeEmail: { equals: "m@x.gr", mode: "insensitive" },
                inviteType: "signup", relationshipType: "agent_client", consumedAt: null,
            }),
            data: { consumedAt: expect.any(Date), inviteeUserId: "cust-1" },
        })
        // Scoped to the session's own relationships — an id alone never suffices.
        expect(db.relFindFirst.mock.calls[0][0]).toMatchObject({ where: { id: "rel-1", policyholderUserId: "cust-1" } })
        expect(db.relUpdateMany).toHaveBeenCalledWith({
            where: { id: "rel-1", status: "pending_activation" },
            data: { status: "active", activationStatus: "activated" },
        })
        expect(announce).toHaveBeenCalledWith(expect.objectContaining({ customerUserId: "cust-1", advisorUserId: "agent-1" }))
    })

    it("an address nobody has proven cannot accept: the link goes out, nothing is written (security review H1)", async () => {
        // Registering an address needs no inbox (autoconfirm). A squatter who
        // accepted the advisor would receive the real person's documents.
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue({ dbUser: { ...CUSTOMER_SESSION.dbUser, emailVerified: null } } as any)
        db.relFindFirst.mockResolvedValue({ id: "rel-1", status: "pending_activation", agentUserId: "agent-1" })
        expect(await acceptAdvisorRelationship("rel-1")).toEqual({ success: false, error: "EMAIL_NOT_VERIFIED" })
        expect(resendVerificationEmail).toHaveBeenCalledWith("m@x.gr", "el")
        expect(db.relUpdateMany).not.toHaveBeenCalled()
        expect(announce).not.toHaveBeenCalled()
    })

    it("someone else's relationship is NOT_FOUND; an ended one is not revived; anonymous is refused", async () => {
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue(CUSTOMER_SESSION)
        db.relFindFirst.mockResolvedValue(null)
        expect(await acceptAdvisorRelationship("rel-other")).toEqual({ success: false, error: "NOT_FOUND" })
        db.relFindFirst.mockResolvedValue({ id: "rel-1", status: "terminated", agentUserId: "agent-1" })
        expect(await acceptAdvisorRelationship("rel-1")).toEqual({ success: false, error: "NOT_PENDING" })
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue(null)
        expect(await acceptAdvisorRelationship("rel-1")).toEqual({ success: false, error: "UNAUTHORIZED" })
        expect(db.relUpdateMany).not.toHaveBeenCalled()
    })
})
