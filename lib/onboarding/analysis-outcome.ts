import { EXTRACTION_EMPTY_CODE } from "@/lib/wallet/unread-policy"

/**
 * What the first upload's reading came to — the word the onboarding screen
 * renders. One mapping, used by the action that STARTS the reading and by the
 * poll that watches it, so a run cannot mean one thing when it finishes fast
 * and another when it is polled (journeys audit 2026-11-25, B13).
 *
 * `needs_review`: the document was read and carries no policy (no identity,
 * no period, no coverages — lib/wallet/unread-policy.ts), or the document gate
 * refused the stored file. The row is kept and stamped; it is NOT
 * `completed`, because nothing was established.
 *
 * `running`: a run is queued or executing. The screen polls; it never calls
 * a running reading «ready».
 */
export type OnboardingAnalysisStatus = "completed" | "running" | "queued" | "failed" | "needs_review"

export interface OnboardingAnalysisResult {
    success: boolean
    status: OnboardingAnalysisStatus
    gapCount?: number
    /** The run to poll while `running`. */
    runId?: string
    /**
     * A CODE, never prose: `UNAUTHORIZED` (the session ended — the screen
     * offers sign-in and keeps the chosen file), a keep-and-inform code
     * (AI_CONSENT_REQUIRED, TOKEN_LIMIT_BLOCKED…), or the reading's own code.
     */
    error?: string
}

/** Run statuses in which an executor may still be working. */
export const IN_FLIGHT_RUN_STATUSES = ["queued", "running"] as const

/** A run's terminal or in-flight state, as the onboarding screen reads it. */
export function onboardingOutcomeOfRun(run: { status: string; failureCode: string | null }): OnboardingAnalysisResult {
    if ((IN_FLIGHT_RUN_STATUSES as readonly string[]).includes(run.status)) {
        return { success: true, status: "running" }
    }
    if (run.status === "completed" || run.status === "completed_with_warnings") {
        return { success: true, status: "completed" }
    }
    const code = run.failureCode ?? undefined
    // The deep path ends an empty extraction (or a stored file the gate
    // refused) as a failed run carrying the code; the screen gets the same
    // honest word as the basic path.
    if (run.status === "failed" && (code === EXTRACTION_EMPTY_CODE || code?.startsWith("DOCUMENT_REJECTED_"))) {
        return { success: false, status: "needs_review", error: code }
    }
    // failed, blocked, or a status this mapping has never seen: not «ready».
    return { success: false, status: "failed", ...(code ? { error: code } : {}) }
}
