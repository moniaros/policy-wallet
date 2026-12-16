"use server"

import { getAuthenticatedUser, getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { PolicyService } from "@/lib/services/policy.service"
import { DocumentGateError } from "@/lib/ingestion/ingest-policy-document"
import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { enqueueAnalysisRun } from "@/lib/services/analysis/analysis-queue"
import { reapOwnStaleRuns } from "@/lib/services/analysis/reap-own-stale-runs"
import { IN_FLIGHT_RUN_STATUSES, onboardingOutcomeOfRun, type OnboardingAnalysisResult } from "@/lib/onboarding/analysis-outcome"
import { logger } from "@/lib/logger"
import { canUserAddPolicy, getUpgradeMessage } from "@/lib/subscription-limits"
import { displayPersonName, firstNameLabel } from "@/lib/wallet/policy-identity"
import { PREFERENCE_CHANNELS } from "@/lib/notifications/preference-channels"
import { readLiveGapRows } from "@/lib/gaps/gap-rows"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { applyInviteRedemption } from "@/lib/invites/redeem-invite"
import { safeInternalPath } from "@/lib/auth/safe-redirect"

const ONBOARDING_REMINDER_EVENT_TYPES = [
    "policy_expiring",
    "pending_questionnaire",
    "renewal_milestone",
    // Backward-compatible aliases used in some parts of the app/API.
    "questionnaire_received",
]

async function syncOnboardingReminderPreferences(
    userId: string,
    reminderOptIn: boolean,
    reminderChannels: string[]
) {
    // Only channels the product can deliver on outside the app — derived, so a
    // newly implemented transport is accepted here without this file changing.
    const selectedChannels = new Set(
        reminderChannels
            .map((channel) => String(channel).toLowerCase().trim())
            .filter((channel) => (PREFERENCE_CHANNELS as string[]).includes(channel))
    )

    const ops: Promise<unknown>[] = []
    for (const eventType of ONBOARDING_REMINDER_EVENT_TYPES) {
        for (const channel of PREFERENCE_CHANNELS) {
            const enabled = reminderOptIn && selectedChannels.has(channel)
            ops.push(
                db.notificationPreference.upsert({
                    where: {
                        userId_eventType_channel: {
                            userId,
                            eventType,
                            channel,
                        },
                    },
                    update: { enabled },
                    create: {
                        userId,
                        eventType,
                        channel,
                        enabled,
                    },
                })
            )
        }
    }

    await Promise.all(ops)
}

export async function completeOnboardingStep(step: number, data?: any) {
    const { dbUser } = await getAuthenticatedUser()
    const userId = dbUser.id

    // Get or create policyholder profile
    let profile = await db.policyholderProfile.findUnique({
        where: { userId }
    })

    if (!profile) {
        profile = await db.policyholderProfile.create({
            data: {
                userId,
                preferences: {}
            }
        })
    }

    const currentPreferences = (profile.preferences as Record<string, any>) || {}
    const payload = (data && typeof data === "object") ? data : {}
    const {
        onboardingReminderOptIn,
        onboardingReminderChannels,
        ...persistedPayload
    } = payload as Record<string, any>

    const updatedPreferences: Record<string, any> = {
        ...currentPreferences,
        onboardingStep: step,
        ...persistedPayload, // Merge step data except reminder channel payload (stored in notification_preferences)
    }

    const shouldComplete = Boolean(payload?.markCompleted) || step >= 7

    if (shouldComplete) {
        updatedPreferences.onboardingCompleted = true
        updatedPreferences.onboardingCompletedAt = new Date().toISOString()
        updatedPreferences.showTour = true
    }

    await db.policyholderProfile.update({
        where: { userId },
        data: {
            preferences: updatedPreferences
        }
    })

    const hasReminderChoice = Object.prototype.hasOwnProperty.call(payload, "onboardingReminderOptIn")
    if (hasReminderChoice) {
        const reminderOptIn = Boolean(onboardingReminderOptIn)
        const reminderChannels = Array.isArray(onboardingReminderChannels)
            ? onboardingReminderChannels
            : []
        await syncOnboardingReminderPreferences(userId, reminderOptIn, reminderChannels)
    }

    revalidatePath("/onboarding")

    if (shouldComplete) {
        // The client navigates to this: a same-origin path only, never `//host`.
        const redirectTo = safeInternalPath(payload?.redirectTo, "/home")
        // Return the destination instead of redirect()-ing here. A server-side
        // redirect() throws a NEXT_REDIRECT control-flow error, which the client
        // caller's try/catch swallowed (surfacing as a false "could not finish
        // onboarding" toast, e.g. after sending an advisor invite). The caller
        // navigates client-side with this value.
        return { redirectTo }
    }
}

export async function uploadOnboardingPolicy(formData: FormData) {
    // A session that ended mid-upload is ANSWERED, not redirected (journeys
    // audit B11): getAuthenticatedUser() threw a redirect out of the action,
    // the screen lost the chosen file, and the person never learned why. The
    // screen says «Η σύνδεση έληξε» with a sign-in link back to onboarding.
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false as const, error: "UNAUTHORIZED" as const }
    const { dbUser } = auth
    const userId = dbUser.id

    // The limit is asked BEFORE the file is read, and answered with a CODE the
    // uploader renders as «the plan is full». The message used to travel alone
    // and UploadScreen discarded it for a generic upload failure (journeys
    // audit 2026-11-25, B4).
    const canAdd = await canUserAddPolicy(userId)
    if (!canAdd.allowed) {
        return {
            success: false as const,
            code: "POLICY_LIMIT_REACHED" as const,
            capacity: { used: canAdd.current ?? canAdd.limit ?? 0, limit: canAdd.limit ?? null },
            error: getUpgradeMessage("policy_limit_reached", resolveUserLanguage(dbUser.preferredLanguage)),
        }
    }

    const file = formData.get("file") as File
    if (!file) {
        return { success: false, error: "No file provided" }
    }

    const policyService = new PolicyService(db)

    try {
        const result = await policyService.uploadAndParse(userId, file, resolveUserLanguage(dbUser.preferredLanguage), {
            surface: "onboarding",
            // The person resolved a «needs a confirmation» verdict on these
            // same bytes (UploadScreen re-submits with the flag).
            branchConfirmed: formData.get("branchConfirmed") === "true",
        })

        // Trigger background analysis if not already handled by service (service usually returns 'analyzing' status)
        // The service method uploadAndParse creates a record with 'analyzing' status.
        // We should trigger the background job. In a real app, this would be a queue.
        // Here we might just call it async without awaiting, or rely on a separate worker.
        // For this implementation, we'll let the client poll or show "Analyzing..."

        // Simulating the trigger of background analysis (fire and forget pattern in server actions is tricky, 
        // usually we'd use a queue, but here we can try to call it)
        // However, Vercel server functions might kill execution if we don't await.
        // For onboarding speed, we might not want to wait for full analysis.
        // The service logic:
        /*
        policyService.runBackgroundAnalysis(result.policyId, userId, resolveUserLanguage(dbUser.preferredLanguage))
            .catch(err => console.error("Background analysis error:", err))
        */

        // Instead of fire-and-forget which is unreliable in serverless, we return success 
        // and let the client know it's analyzing.

        // Just ensuring policyholder profile exists
        await db.policyholderProfile.upsert({
            where: { userId },
            create: { userId, preferences: {} },
            update: {}
        })

        return { success: true, policyId: result.policyId }
    } catch (error) {
        // The document gate refused or held the file BEFORE anything was
        // stored or analysed. The CODE travels (wallet.batchUpload.failures
        // localises it); never prose, never the verdict's internals.
        if (error instanceof DocumentGateError) {
            const r = error.rejection
            return {
                success: false as const,
                error: error.code,
                gate: {
                    status: r.status,
                    code: r.code,
                    documentType: r.documentType,
                    documentKind: r.documentKind,
                    detectedBranch: r.detectedBranch,
                    resolvable: r.resolvable,
                    existingPolicyId: r.existingPolicyId ?? null,
                },
            }
        }
        // Log the real error, but do NOT return error.message to the client — it
        // was rendered in a toast during first-run onboarding, leaking a raw
        // (English, sometimes technical) exception. flow.tsx shows a localised
        // "upload failed" when error is absent.
        console.error("Upload error:", error)
        return { success: false as const }
    }
}

export async function redeemInviteCode(code: string) {
    const { dbUser } = await getAuthenticatedUser()

    // Find invite by token
    const invite = await db.invite.findUnique({ where: { token: code } })
    if (!invite) {
        return { success: false, error: "invalid" as const }
    }
    if (invite.consumedAt) {
        return { success: false, error: "already_used" as const }
    }
    if (invite.expiresAt < new Date()) {
        return { success: false, error: "expired" as const }
    }
    // Bind the invite to the addressed email. The token alone must not connect an
    // arbitrary logged-in account to the agent (a forwarded/leaked link, or a code
    // entered from the wrong account) — redemption is only valid for the person it
    // was sent to.
    if (invite.inviteeEmail.trim().toLowerCase() !== (dbUser.email ?? "").trim().toLowerCase()) {
        return { success: false, error: "wrong_account" as const }
    }

    // One redemption core for every kind of invite (lib/invites/redeem-invite.ts).
    // The copy that lived here always made the inviter the agent, so a
    // client→advisor connect invite or a policy share entered as a code built
    // the relationship backwards and announced nothing.
    await applyInviteRedemption(code, dbUser.id)

    // The agent→client signup invite normally finds its relationship
    // pre-created `pending_activation` by createAgentInvite; sendClientInvite
    // (agent onboarding) creates none, so make sure the acceptance lands.
    // Accepting IS the customer's consent: both status and activationStatus.
    if (invite.inviteType === "signup" && invite.relationshipType === "agent_client") {
        await db.customerRelationship.upsert({
            where: {
                agentUserId_policyholderUserId: {
                    agentUserId: invite.inviterUserId,
                    policyholderUserId: dbUser.id,
                },
            },
            create: {
                agentUserId: invite.inviterUserId,
                policyholderUserId: dbUser.id,
                status: "active",
                activationStatus: "activated",
            },
            update: { status: "active", activationStatus: "activated" },
        })
    }

    // Get agent name for confirmation
    const agent = await db.user.findUnique({
        where: { id: invite.inviterUserId },
        select: { name: true },
    })

    return { success: true, agentName: displayPersonName(agent?.name) || "Your advisor" }
}

// What the first upload's reading came to is typed and mapped in
// lib/onboarding/analysis-outcome.ts, so the action that starts a reading and
// the poll that watches it cannot disagree. (A "use server" file exports only
// async functions.)

/** Live classified findings on one policy — the count the screen may state. */
async function liveGapCount(policyId: string): Promise<number> {
    const gaps = await readLiveGapRows({ scope: "classified",
        where: { policyId, status: { in: ["open", "detected", "acknowledged"] } },
        select: { severity: true },
    })
    return gaps.length
}

/**
 * Start the reading of a policy uploaded during onboarding.
 *
 * The deep (Family) reading is ENQUEUED, never executed here (journeys audit
 * 2026-11-25, B13). It used to run `createAndExecuteRun` inline: a whole AI
 * pipeline inside a server action on a route with no explicit time budget. A
 * platform cut left the run `running` with a dead executor, the client's
 * catch turned the cut into «queued», and the home — read-only — never
 * reaped it. Now the run is created (every gate — consent, plan, document,
 * tokens — is the orchestrator's `createRun`, unchanged), handed to the
 * durable queue or, without one, to `after()` exactly as `runPolicyAnalysis`
 * does, and the screen polls `getOnboardingAnalysisStatus`. The home and
 * /wallet reap the person's own dead runs on read.
 *
 * The free path (`extractBasicSummary`) is unchanged: cache-first, claimed,
 * bounded by the caps, and it already answers «in progress» rather than
 * buying a second reading.
 */
export async function triggerOnboardingAnalysis(policyId: string): Promise<OnboardingAnalysisResult> {
    // B11: an ended session is a code the screen explains, not a redirect
    // that loses the chosen file.
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, status: "failed", error: "UNAUTHORIZED" }
    const { dbUser } = auth

    if (!policyId) {
        return { success: false, status: "failed", error: "No policy ID" }
    }

    // Verify the policy belongs to the user
    const policy = await db.policy.findFirst({
        where: { id: policyId, ownerUserId: dbUser.id },
        select: { id: true, lastAnalyzedAt: true },
    })

    if (!policy) {
        return { success: false, status: "failed", error: "Policy not found" }
    }

    // If already analyzed, return results directly
    if (policy.lastAnalyzedAt) {
        // No score here. The provisional protection score rendered on this
        // screen until Aug 2026 — it returned 100 for a portfolio with no
        // detected gaps whether or not anything had really been read, and the
        // score is now removed from the product (run PW-MOBILE-TRANSFORM-01,
        // halt H-001). The gap count is a recorded fact; that renders.
        return { success: true, status: "completed", gapCount: await liveGapCount(policyId) }
    }

    // A run already in flight is watched, not duplicated: the screen polls it.
    const existingRun = await db.policyAnalysisRun.findFirst({
        where: { policyId, userId: dbUser.id },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true },
    })

    if (existingRun && (IN_FLIGHT_RUN_STATUSES as readonly string[]).includes(existingRun.status)) {
        return { success: true, status: "running", runId: existingRun.id }
    }

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    let handedOff = false
    try {
        const { PolicyAnalysisOrchestratorService } = await import("@/lib/services/analysis/policy-analysis-orchestrator.service")
        const orchestrator = new PolicyAnalysisOrchestratorService()

        // Free/Starter get the basic parsed summary only — deep AI (gaps,
        // clarity) is a Plus feature. Onboarding users are typically free.
        const initiator = await db.user.findUnique({ where: { id: dbUser.id }, select: { roles: true } })
        const isAgent = Boolean(initiator?.roles?.includes("agent"))
        if (!isAgent) {
            const { resolveUserEntitlements } = await import("@/lib/subscription-entitlements")
            const { canRunDeepAnalysis } = await import("@/lib/monetization/feature-gates")
            const entitlements = await resolveUserEntitlements(dbUser.id)
            if (!canRunDeepAnalysis(entitlements.tier)) {
                // A document already read for the current extraction version is
                // not read again: extractBasicSummary serves the stored result
                // before any cap or any byte is touched (platform-costs A1).
                const basic = await orchestrator.extractBasicSummary(policyId, dbUser.id)
                // «needs_review» is its own word: the document was read and
                // is not a policy. Not «completed» — the onboarding said «Το
                // διαβάσαμε» over an empty extraction until Sept 2026.
                if (basic.status === "needs_review") {
                    return { success: false, status: "needs_review", error: basic.code }
                }
                // The upload's own reading is still running (a re-mounted
                // screen, a second tap): say so rather than buy another.
                if (basic.status === "in_progress") {
                    return { success: true, status: "running" }
                }
                // A cap refused it. The policy is kept and stamped with the
                // code; the screen says why, in Greek, from the same code.
                if (basic.status === "blocked") {
                    const { classifyAnalysisFailure } = await import("@/lib/services/policy-discard")
                    return { success: false, status: "failed", error: classifyAnalysisFailure({ blockedReason: basic.reason }).code }
                }
                // A failed basic reading has no queued executor to finish it.
                // Keep the upload retryable without overwriting a concurrent success.
                if (basic.status === "failed") {
                    await db.policy.updateMany({
                        where: { id: policyId, ownerUserId: dbUser.id, status: "analyzing" },
                        data: { status: "incomplete" },
                    })
                    return { success: false, status: "failed" }
                }
                return { success: true, status: "completed" }
            }
        }

        // Every gate is createRun's: consent first (no byte reaches a model
        // without it), then the plan, the document and the token budget. A
        // refusal comes back as a `blocked` run carrying its code — the
        // keep-and-inform codes the screen words in Greek.
        const run = await orchestrator.createRun(policyId, dbUser.id)
        if (run.status === "blocked") {
            return onboardingOutcomeOfRun(run)
        }

        // Hand execution to the durable queue when configured; otherwise run
        // it after the response via after() — identical to runPolicyAnalysis.
        // A run another executor already holds (`running`) is left to it; the
        // execution lease would refuse a second one anyway.
        if (run.status === "queued") {
            const queued = await enqueueAnalysisRun(run.id, language)
            if (!queued) {
                after(async () => {
                    try {
                        await orchestrator.executeRun(run.id, language)
                    } catch (error) {
                        logger("error", "Deferred onboarding analysis failed", {
                            policyId,
                            runId: run.id,
                            error: error instanceof Error ? error.message : String(error),
                        })
                    }
                })
            }
        }
        handedOff = true
        return { success: true, status: "running", runId: run.id }
    } catch (error) {
        console.error("Onboarding analysis error:", error)
        // Nothing was handed to an executor, so nothing will move the policy
        // out of 'analyzing': revert it to 'incomplete' so the person sees a
        // clear failure and can retry. A run that WAS handed off is left to
        // its executor and, if that dies, to the reap on the next read.
        if (!handedOff) {
            try {
                await db.policy.update({
                    where: { id: policyId },
                    data: { status: "incomplete" },
                })
            } catch {
                // best-effort
            }
        }
        return { success: false, status: "failed" as const, error: "Analysis failed. Please try again." }
    }
}

/**
 * The onboarding screen's poll of the run `triggerOnboardingAnalysis` started.
 *
 * Owner-scoped like the action that started it (the run must belong to a
 * policy the session owns) and read-only but for one repair: a run whose
 * executor died is reaped through the same own-runs helper the home and
 * /wallet use, so the poll ends on «failed» with a retry instead of spinning
 * to its timeout. Never starts, retries or re-buys a reading.
 */
export async function getOnboardingAnalysisStatus(policyId: string, runId: string): Promise<OnboardingAnalysisResult> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, status: "failed", error: "UNAUTHORIZED" }
    const { dbUser } = auth
    if (!policyId || !runId) return { success: false, status: "failed" }

    const policy = await db.policy.findFirst({
        where: { id: policyId, ownerUserId: dbUser.id },
        select: { id: true },
    })
    if (!policy) return { success: false, status: "failed" }

    const readRun = () =>
        db.policyAnalysisRun.findFirst({
            where: { id: runId, policyId },
            select: { id: true, status: true, failureCode: true },
        })
    let run = await readRun()
    if (!run) return { success: false, status: "failed" }

    if (run.status === "running" && (await reapOwnStaleRuns(dbUser.id, [policyId])) > 0) {
        run = (await readRun()) ?? run
    }

    const outcome = onboardingOutcomeOfRun(run)
    if (outcome.status === "running") return { ...outcome, runId: run.id }
    if (outcome.status === "completed") return { ...outcome, gapCount: await liveGapCount(policyId) }
    return outcome
}

export async function dismissTour() {
    const { dbUser } = await getAuthenticatedUser()

    const profile = await db.policyholderProfile.findUnique({
        where: { userId: dbUser.id }
    })

    if (!profile) return

    await db.policyholderProfile.update({
        where: { userId: dbUser.id },
        data: {
            preferences: {
                ...(profile.preferences as any),
                showTour: false
            }
        }
    })

    revalidatePath("/wallet")
}
