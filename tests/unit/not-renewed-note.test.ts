/**
 * B2 (journeys audit 2026-11-25): the home's one primary action — «Έχετε
 * ανανεωτήριο;» — could be held for ever by a policy the customer let lapse or
 * replaced, and nothing let them answer «no» short of deleting the history.
 *
 * The answer is an owner-only note in acordData (no schema change), read by one
 * predicate, writable only over a policy the lifecycle already calls expired.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"

import { isMarkedNotRenewed, readLifecycleNote, withLifecycleNote } from "@/lib/wallet/lifecycle-note"
import { endedWithoutSuccessor } from "@/lib/todo/build"

vi.mock("@/lib/db", () => ({
    db: {
        policy: { findUnique: vi.fn(), update: vi.fn() },
        user: { findUnique: vi.fn() },
        subscription: { findFirst: vi.fn() },
    },
}))
const mockAuth = vi.fn()
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUserOrNull: (...args: unknown[]) => mockAuth(...args),
    getAuthenticatedUser: vi.fn(),
}))
const mockAccess = vi.fn()
vi.mock("@/lib/policy-access", () => ({ getPolicyAccess: (...args: unknown[]) => mockAccess(...args) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(() => ({ auth: { getUser: vi.fn() } })) }))
vi.mock("@/lib/email/invite-emails", () => ({ sendPolicyInviteEmail: vi.fn(), sendPolicySharedAccessEmail: vi.fn() }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: { ensureAutomationThread: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/server", () => ({ after: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@/lib/storage", () => ({ uploadFile: vi.fn(), deleteFile: vi.fn() }))
vi.mock("@/lib/services/ai", () => ({ getAIService: vi.fn() }))
vi.mock("@/lib/services/gap-analysis.service", () => ({ GapAnalysisService: vi.fn() }))
vi.mock("@/lib/services/gap-engine", () => ({ refreshProtectionScore: vi.fn() }))
vi.mock("@/lib/services/policy.service", () => ({ PolicyService: vi.fn() }))
vi.mock("@/lib/services/analysis/analysis-queue", () => ({ enqueueAnalysisRun: vi.fn(async () => true) }))
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({ PolicyAnalysisOrchestratorService: vi.fn() }))
vi.mock("@/lib/token-tracking", () => ({ canUserUseTokens: vi.fn() }))
vi.mock("@/lib/subscription-limits", () => ({
    canUserAddPolicy: vi.fn(),
    canUserUseFeature: vi.fn(),
    getUserSubscription: vi.fn(),
    SUBSCRIPTION_LIMITS: {},
}))
vi.mock("@google/generative-ai", () => ({ GoogleGenerativeAI: vi.fn() }))

import { db } from "@/lib/db"
import { setPolicyNotRenewed } from "@/app/(protected)/wallet/actions"

const OWNER = { id: "u1", email: "u@x.gr", roles: "policyholder", preferredLanguage: "el" }
const ENDED = { id: "p1", status: "active", endDate: new Date("2025-01-01T00:00:00Z"), policyNumber: "ABC-1", insurerName: "Interamerican", acordData: { coverages: [] } }
const LIVE = { ...ENDED, endDate: new Date("2099-01-01T00:00:00Z") }

describe("the note itself", () => {
    it("round-trips, keeps every other key, and can be taken back", () => {
        const noted = withLifecycleNote({ coverages: [1], processingError: null }, true, new Date("2026-11-25T00:00:00Z"))
        expect(noted.coverages).toEqual([1])
        expect(readLifecycleNote(noted)).toEqual({ kind: "not_renewed", recordedAt: "2026-11-25T00:00:00.000Z" })
        expect(isMarkedNotRenewed({ acordData: noted })).toBe(true)
        const undone = withLifecycleNote(noted, false)
        expect("lifecycleNote" in undone).toBe(false)
        expect(isMarkedNotRenewed({ acordData: undone })).toBe(false)
    })

    it("ignores anything else stored under the key", () => {
        expect(isMarkedNotRenewed({ acordData: { lifecycleNote: { kind: "renewed", recordedAt: "x" } } })).toBe(false)
        expect(isMarkedNotRenewed({ acordData: null })).toBe(false)
    })
})

describe("setPolicyNotRenewed — owner only, expired only", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockAuth.mockResolvedValue({ dbUser: OWNER })
        mockAccess.mockResolvedValue({ exists: true, isOwner: true, canRead: true, canWrite: true })
        ;(db.policy.findUnique as any).mockResolvedValue(ENDED)
    })

    it("writes the note over an expired policy the caller owns", async () => {
        expect(await setPolicyNotRenewed("p1", true)).toEqual({ success: true })
        const data = (db.policy.update as any).mock.calls[0][0].data
        expect(isMarkedNotRenewed({ acordData: data.acordData })).toBe(true)
        expect(data.acordData.coverages).toEqual([])
        expect(Object.keys(data)).toEqual(["acordData"])
    })

    it("refuses a grant-holder with write access — it is the owner's statement", async () => {
        mockAccess.mockResolvedValue({ exists: true, isOwner: false, canRead: true, canWrite: true })
        expect(await setPolicyNotRenewed("p1", true)).toEqual({ error: "Unauthorized" })
        expect(db.policy.update).not.toHaveBeenCalled()
    })

    it("refuses to silence a policy that has not ended", async () => {
        ;(db.policy.findUnique as any).mockResolvedValue(LIVE)
        expect(await setPolicyNotRenewed("p1", true)).toEqual({ error: "NOT_EXPIRED" })
        expect(db.policy.update).not.toHaveBeenCalled()
    })

    it("refuses an anonymous caller and malformed input before any read", async () => {
        mockAuth.mockResolvedValue(null)
        expect(await setPolicyNotRenewed("p1", true)).toEqual({ error: "Unauthorized" })
        expect(await setPolicyNotRenewed("", true)).toEqual({ error: "INVALID_INPUT" })
        expect(db.policy.findUnique).not.toHaveBeenCalled()
    })

    it("can always be taken back by the owner", async () => {
        ;(db.policy.findUnique as any).mockResolvedValue({ ...LIVE, acordData: withLifecycleNote({}, true) })
        expect(await setPolicyNotRenewed("p1", false)).toEqual({ success: true })
        expect(isMarkedNotRenewed({ acordData: (db.policy.update as any).mock.calls[0][0].data.acordData })).toBe(false)
    })
})

describe("the home and «Ενέργειες» read the note", () => {
    const now = new Date("2026-12-22T10:00:00Z")
    const ended = {
        id: "p1", lineOfBusiness: "motor", status: "active", startDate: new Date("2025-09-03"), endDate: new Date("2026-09-03"),
        acordData: { vehicle: { plateNumber: "ΙΚΖ-4821" } } as Record<string, unknown>, lastAnalyzedAt: null, insurerName: "Interamerican", policyNumber: "1",
    }

    it("asks about an ended policy until the owner marks it not renewed", () => {
        expect(endedWithoutSuccessor([ended], now).map((p) => p.id)).toEqual(["p1"])
        expect(endedWithoutSuccessor([{ ...ended, acordData: withLifecycleNote(ended.acordData, true) }], now)).toEqual([])
    })

    it("stops asking once the same vehicle has a policy in force, and only then", () => {
        const renewed = { ...ended, id: "p2", policyNumber: "2", startDate: new Date("2026-09-03"), endDate: new Date("2027-09-03") }
        expect(endedWithoutSuccessor([ended, renewed], now)).toEqual([])
        const otherCar = { ...renewed, acordData: { vehicle: { plateNumber: "ΧΑΒ-3440" } } }
        expect(endedWithoutSuccessor([ended, otherCar], now).map((p) => p.id)).toEqual(["p1"])
    })

    it("leads both pages from the one list", () => {
        for (const file of ["app/(protected)/dashboard/PolicyholderHome.tsx", "lib/todo/load.ts"]) {
            expect(readFileSync(file, "utf-8")).toMatch(/buildTodo\(\{/)
        }
    })
})
