/**
 * Deleting a policy: storage first, and a failed object delete KEEPS the row —
 * journeys audit 2026-11-25, A13.
 *
 * `deletePolicy` called `deleteFile` per document, ignored the boolean it
 * returns on a storage error, and hard-deleted the row anyway: a personal-data
 * object no export or erasure can reach, which is exactly what CLAUDE.md's
 * discard rule forbids («a failed storage delete keeps the row»). The admin
 * delete had the same shape. And the owner's notice interpolated the raw
 * identity columns, so deleting a failed upload printed
 * `__PENDING_EXTRACTION__` / `Unknown Insurer` (or, after the outbound scrub, a
 * sentence that named no policy).
 *
 * THE GUARD enumerates every non-test file under app/ and lib/ that calls
 * `deleteFile(` and fails on a call whose result is thrown away (a bare
 * `await deleteFile(…)` statement). A best-effort delete is allowed only with
 * an exemption and a reason. Probe:
 * tests/fixtures/guard-probes/storage-delete-result-ignored.ts.txt.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const mockGetAuthenticatedUserOrNull = vi.fn()
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUserOrNull: (...args: unknown[]) => mockGetAuthenticatedUserOrNull(...args),
    getAuthenticatedUser: vi.fn(),
}))

const dbMock = vi.hoisted(() => ({
    policy: { findUnique: vi.fn(), delete: vi.fn() },
    opportunity: { deleteMany: vi.fn() },
    activityLog: { create: vi.fn() },
    accessGrant: { findFirst: vi.fn(), update: vi.fn() },
    reviewEntry: { updateMany: vi.fn() },
    $transaction: vi.fn(async (steps: unknown[]) => Promise.all(steps)),
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))

const deleteFile = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => true))
vi.mock("@/lib/storage", () => ({ uploadFile: vi.fn(), deleteFile: (...a: unknown[]) => deleteFile(...a) }))

const emit = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({})))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: (...a: unknown[]) => emit(...a), emitToMany: vi.fn() }))
vi.mock("@/lib/events/publishers", () => ({ publishPolicyDeleted: vi.fn() }))
const access = vi.hoisted(() => ({ isOwner: true }))
vi.mock("@/lib/policy-access", () => ({
    getPolicyAccess: vi.fn(async () => ({ exists: true, canRead: true, canDelete: true, isOwner: access.isOwner })),
}))
vi.mock("@/lib/agent-visibility", () => ({
    getPolicyGranteeUserIds: vi.fn(async () => []),
    resolvePolicyAdvisors: vi.fn(async () => []),
}))

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(() => ({ auth: { getUser: vi.fn() } })) }))
vi.mock("@/lib/email/invite-emails", () => ({ sendPolicyInviteEmail: vi.fn(), sendPolicySharedAccessEmail: vi.fn() }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: { ensureAutomationThread: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/server", () => ({ after: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@/lib/services/ai", () => ({ getAIService: vi.fn() }))
vi.mock("@/lib/services/gap-analysis.service", () => ({ GapAnalysisService: vi.fn() }))
vi.mock("@/lib/services/gap-engine", () => ({ refreshProtectionScore: vi.fn(async () => undefined) }))
vi.mock("@/lib/services/policy.service", () => ({ PolicyService: vi.fn() }))
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({ PolicyAnalysisOrchestratorService: vi.fn() }))
vi.mock("@/lib/token-tracking", () => ({ canUserUseTokens: vi.fn() }))
vi.mock("@/lib/subscription-limits", () => ({
    canUserAddPolicy: vi.fn(),
    canUserUseFeature: vi.fn(),
    getUpgradeMessage: vi.fn(),
    getUserSubscription: vi.fn(),
    SUBSCRIPTION_LIMITS: {},
}))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveUserEntitlements: vi.fn() }))

import { deletePolicy } from "@/app/(protected)/wallet/actions"
import { policyRemovedOwnerMessage } from "@/lib/wallet/policy-removed-notice"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { el } from "@/lib/i18n/translations/el"

const PLACEHOLDER_POLICY = {
    id: "p1",
    ownerUserId: "owner-1",
    createdByUserId: "owner-1",
    policyNumber: "PENDING-1786738708923",
    insurerName: "__PENDING_EXTRACTION__",
    lineOfBusiness: "motor",
    createdAt: new Date("2026-11-03T10:00:00Z"),
    documents: [
        { id: "d1", fileUrl: "https://x.supabase.co/storage/v1/object/policies/a.pdf" },
        { id: "d2", fileUrl: "https://x.supabase.co/storage/v1/object/policies/b.pdf" },
    ],
}

describe("deletePolicy keeps the row when storage refuses (A13)", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetAuthenticatedUserOrNull.mockResolvedValue({
            dbUser: { id: "owner-1", email: "owner@example.com", name: "Owner", roles: "policyholder", preferredLanguage: "el" },
        })
        dbMock.policy.findUnique.mockResolvedValue(PLACEHOLDER_POLICY)
        deleteFile.mockResolvedValue(true)
    })

    it("a failed object delete returns STORAGE_DELETE_FAILED and deletes nothing in the database", async () => {
        deleteFile.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
        const result = await deletePolicy("p1")
        expect(result).toEqual({ error: "STORAGE_DELETE_FAILED" })
        expect(dbMock.policy.delete).not.toHaveBeenCalled()
        expect(dbMock.opportunity.deleteMany).not.toHaveBeenCalled()
        expect(emit).not.toHaveBeenCalled()
    })

    it("a thrown storage call counts as a failure, not a success", async () => {
        deleteFile.mockRejectedValueOnce(new Error("network"))
        expect(await deletePolicy("p1")).toEqual({ error: "STORAGE_DELETE_FAILED" })
        expect(dbMock.policy.delete).not.toHaveBeenCalled()
    })

    it("the person is told the policy stayed — not that they are unauthorised", () => {
        const message = mapWalletErrorToMessage("STORAGE_DELETE_FAILED", el, "deletePolicy")
        expect(message).toBe(el.wallet.errors.deleteStorageFailed)
        expect(message).not.toBe(el.wallet.errors.deleteUnauthorized)
    })

    it("when every object goes, the row goes, and the owner's notice prints no placeholder", async () => {
        const result = await deletePolicy("p1")
        expect(result).toEqual({ success: true })
        expect(dbMock.policy.delete).toHaveBeenCalledWith({ where: { id: "p1" } })
        const ownerNotice = emit.mock.calls.map((c) => c[0] as any).find((p) => p.userId === "owner-1")
        expect(ownerNotice).toBeTruthy()
        const text = `${ownerNotice.message.el} ${ownerNotice.message.en}`
        expect(text).not.toMatch(/PENDING|__PENDING_EXTRACTION__|Unknown Insurer/)
        // Still says WHICH policy: its branch and the day it was added.
        expect(ownerNotice.message.el).toMatch(/αυτοκινήτου/)
        expect(ownerNotice.message.el).toMatch(/03\/11\/2026/)
    })
})

describe("a managing agent's delete leaves the owner's private review records", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        dbMock.policy.findUnique.mockResolvedValue(PLACEHOLDER_POLICY)
        deleteFile.mockResolvedValue(true)
        access.isOwner = true
    })

    it("detaches the owner's records in the delete's own transaction", async () => {
        access.isOwner = false
        mockGetAuthenticatedUserOrNull.mockResolvedValue({
            dbUser: { id: "agent-1", email: "agent@example.com", name: "Agent", roles: "agent", preferredLanguage: "el" },
        })
        await deletePolicy("p1")
        // The share with THIS agent ends; one with a relative is not the agent's to end.
        expect(dbMock.reviewEntry.updateMany.mock.calls).toEqual([
            [{ where: { policyId: "p1", userId: "owner-1", recipientId: "agent-1" }, data: { recipientId: null } }],
            [{ where: { policyId: "p1", userId: "owner-1" }, data: { policyId: null } }],
        ])
        expect(dbMock.$transaction.mock.calls[0][0]).toHaveLength(3)
        expect(dbMock.reviewEntry.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
            dbMock.policy.delete.mock.invocationCallOrder[0]
        )
    })

    it("the owner's own delete still removes them with the policy", async () => {
        mockGetAuthenticatedUserOrNull.mockResolvedValue({
            dbUser: { id: "owner-1", email: "owner@example.com", name: "Owner", roles: "policyholder", preferredLanguage: "el" },
        })
        await deletePolicy("p1")
        expect(dbMock.reviewEntry.updateMany).not.toHaveBeenCalled()
        expect(dbMock.policy.delete).toHaveBeenCalled()
    })
})

describe("the owner's removal notice names the policy through policyLabel", () => {
    it("a readable identity is named as insurer (number)", () => {
        const m = policyRemovedOwnerMessage({ insurerName: "Interamerican", policyNumber: "12345", lineOfBusiness: "motor", createdAt: new Date() })
        expect(m.el).toBe("Το ασφαλιστήριο Interamerican (12345) διαγράφηκε από το πορτοφόλι σας.")
        expect(m.en).toBe("Policy Interamerican (12345) was removed from your wallet.")
    })

    it("an unrecognised line with no identity still names the day it was added", () => {
        const m = policyRemovedOwnerMessage({ insurerName: "Unknown Insurer", policyNumber: "PENDING-1", lineOfBusiness: "zzz", createdAt: new Date("2026-11-03T10:00:00Z") })
        expect(m.el).toMatch(/^Το ασφαλιστήριο που προσθέσατε στις 03\/11\/2026 διαγράφηκε/)
        expect(m.el).not.toMatch(/Unknown|PENDING/)
    })
})

// ── Guard: no storage delete's answer is thrown away ───────────────────────

const ROOTS = ["app", "lib"]
const EXEMPT: Record<string, string> = {
    "app/onboarding/agent/actions.ts":
        "rollback of an object uploaded seconds earlier whose profile write failed — no row points at it, so there is nothing to keep; best-effort by definition",
}

function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p, out)
        else if (/\.(ts|tsx)$/.test(name)) out.push(p)
    }
    return out
}

function stripComments(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1")
}

/** A `deleteFile(` call used as a bare statement — its true/false answer discarded. */
export function discardedStorageDeletes(src: string): string[] {
    const code = stripComments(src)
    const hits: string[] = []
    const re = /(^|[\n;{}]|\)\s)[ \t]*await\s+deleteFile\([^\n]*/g
    let m: RegExpExecArray | null
    while ((m = re.exec(code))) hits.push(m[0].trim())
    return hits
}

describe("guard: a storage delete's answer decides whether the row goes", () => {
    const files = ROOTS.flatMap((r) => walk(r)).filter((f) => /\bdeleteFile\(/.test(stripComments(readFileSync(f, "utf-8"))))

    it("enumerates the real callers (the floor catches a scan that silently stopped matching)", () => {
        expect(files.length).toBeGreaterThanOrEqual(5)
        expect(files).toContain("app/(protected)/wallet/actions.ts")
        expect(files).toContain("app/(protected)/admin/policy-actions.ts")
    })

    it("no caller throws the result away, outside a stated exemption", () => {
        const offenders = files
            .filter((f) => !(f in EXEMPT))
            .flatMap((f) => discardedStorageDeletes(readFileSync(f, "utf-8")).map((hit) => `${f}: ${hit}`))
        expect(offenders).toEqual([])
    })

    it("the exemptions still exist", () => {
        for (const f of Object.keys(EXEMPT)) expect(files, `${f} is exempt but no longer calls deleteFile`).toContain(f)
    })

    it("probe: the detector flags the shape that shipped", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/storage-delete-result-ignored.ts.txt", "utf-8")
        expect(discardedStorageDeletes(probe).length).toBe(2)
        // ...and accepts the consumed forms.
        expect(discardedStorageDeletes("const ok = await deleteFile(u)\nif (!await deleteFile(u)) return")).toEqual([])
    })
})
