import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * createPolicy speaks the language the person chose IN THE APP (journeys audit
 * 2026-11-25, A20).
 *
 * It read `user.user_metadata?.language || 'en'` — the Supabase metadata
 * written once at signup, which a language switch in the app never updates
 * (that writes `preferredLanguage` only), with an ENGLISH fallback on a
 * Greek-default product. The value drives runBackgroundAnalysis and with it the
 * failure / quota-blocked notifications for the upload. Every other path reads
 * `resolveUserLanguage(dbUser.preferredLanguage)`; so does this one now.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
// Run the deferred analysis inline so the language it receives is observable.
const afterTasks: Array<() => Promise<void>> = []
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => { afterTasks.push(fn) } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/storage", () => ({ uploadFile: vi.fn(), deleteFile: vi.fn() }))
vi.mock("@/lib/supabase/storage-download", () => ({ isOwnedStorageUrl: vi.fn(() => true) }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn() }))
vi.mock("@/lib/api-auth", () => ({ hasAnyRole: vi.fn(() => false) }))
vi.mock("@/lib/services/ai", () => ({ getAIService: vi.fn() }))
vi.mock("@/lib/services/gap-analysis.service", () => ({ GapAnalysisService: class { } }))
vi.mock("@/lib/services/analysis/analysis-queue", () => ({ enqueueAnalysisRun: vi.fn() }))
vi.mock("@/lib/services/gap-engine", () => ({ refreshProtectionScore: vi.fn() }))
vi.mock("@/lib/policy-status", () => ({ resolveCoverageEndDate: vi.fn() }))
const runBackgroundAnalysis = vi.hoisted(() => vi.fn(async () => {}))
vi.mock("@/lib/services/policy.service", () => ({ PolicyService: class { runBackgroundAnalysis = runBackgroundAnalysis } }))
vi.mock("@/lib/token-tracking", () => ({ canUserUseTokens: vi.fn() }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveUserEntitlements: vi.fn() }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: {} }))
vi.mock("@/lib/email/invite-emails", () => ({ sendPolicyInviteEmail: vi.fn(), sendPolicySharedAccessEmail: vi.fn() }))
vi.mock("@/lib/services/analysis/policy-analysis-orchestrator.service", () => ({ PolicyAnalysisOrchestratorService: class { } }))
vi.mock("@/lib/wallet/policy-review", () => ({ buildPolicyReviewData: vi.fn(), sumInsuredTargetPath: vi.fn() }))
vi.mock("@/lib/subscription-limits", () => ({
    canUserAddPolicy: vi.fn(async () => ({ allowed: true })),
    canUserUseFeature: vi.fn(),
    getUserSubscription: vi.fn(),
    SUBSCRIPTION_LIMITS: {},
}))
vi.mock("@/lib/journey/conversion-events", () => ({ recordConversionEvent: vi.fn() }))
vi.mock("@/lib/ingestion/ingest-policy-document", () => ({
    ingestPolicyDocument: vi.fn(async () => ({ ok: true, policyId: "pol-1", lineOfBusiness: "motor", verdict: { documentType: "policy_schedule" } })),
}))

const getUser = vi.fn()
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ auth: { getUser: (...a: unknown[]) => getUser(...a) } })) }))
const userFindUnique = vi.fn()
vi.mock("@/lib/db", () => ({
    db: {
        user: { findUnique: (...a: unknown[]) => userFindUnique(...a) },
        activityLog: { create: vi.fn(async () => ({})) },
    },
}))

import { createPolicy } from "@/app/(protected)/wallet/actions"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"

function uploadForm() {
    const fd = new FormData()
    fd.set("lineOfBusiness", "motor")
    fd.set("file", new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "policy.pdf", { type: "application/pdf" }))
    return fd
}

async function languageOfDeferredAnalysis(): Promise<unknown> {
    afterTasks.length = 0
    await createPolicy(uploadForm())
    for (const task of afterTasks) await task()
    expect(runBackgroundAnalysis).toHaveBeenCalledTimes(1)
    return (runBackgroundAnalysis.mock.calls as unknown as unknown[][])[0][2]
}

beforeEach(() => {
    vi.clearAllMocks()
})

describe("createPolicy's notification language comes from the DB row (A20)", () => {
    // The session's row comes from the claim-aware resolver (security review
    // 2026-11-25, C1), which returns the WHOLE row — preferredLanguage included.
    const session = (preferredLanguage: string, metadata: Record<string, unknown> = {}) =>
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValue({
            supabaseUser: { id: "sb-1", email: "m@example.gr", user_metadata: metadata },
            dbUser: { id: "db-1", email: "m@example.gr", preferredLanguage },
        } as any)

    it("metadata says nothing → Greek from preferredLanguage, not the old English fallback", async () => {
        session("el")
        expect(await languageOfDeferredAnalysis()).toBe("el")
    })

    it("a language switched in the app wins over the signup-time metadata", async () => {
        session("en", { language: "el" })
        expect(await languageOfDeferredAnalysis()).toBe("en")
    })

    it("resolves the session through the claim-aware resolver, never a lookup by email of its own", async () => {
        session("el")
        await languageOfDeferredAnalysis()
        expect(getAuthenticatedUserOrNull).toHaveBeenCalled()
        expect(userFindUnique).not.toHaveBeenCalled()
        expect(getUser).not.toHaveBeenCalled()
    })
})
