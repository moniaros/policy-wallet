"use client"
import { useEffect, useMemo, useState } from "react"
import { ANALYSIS_POLL_TIMEOUT_MS, nextPollDelay } from "@/hooks/usePolling"
import Link from "next/link"
import { runPolicyAnalysis, ignoreGap, notifyAgentAboutGap, confirmGap } from "../actions"
import { requestAiConsent } from "@/app/(protected)/agent/actions"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { Sparkles, AlertTriangle, Lightbulb, EyeOff, Loader2, RefreshCw, HelpCircle } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { UpgradeModal } from "@/components/monetization/UpgradeModal"
import type { ManualAnalysisAction } from "@/lib/wallet/analysis-state"
import type { FeatureKey } from "@/lib/monetization/feature-gates"
import { AiDisclaimer } from "@/components/ui/AiDisclaimer"
import { AiConsentModal } from "@/components/ui/AiConsentModal"

import { useLanguage } from "@/contexts/LanguageContext"
import { toGreekUppercaseNoAccents } from "@/lib/i18n/text-format"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { GapReportList } from "@/components/wallet/gap-report/GapReportList"
import type { GapReportItem } from "@/lib/wallet/gap-report"
import { FindingsProvenanceLine } from "@/components/gaps/FindingsProvenanceLine"
import type { ProvenanceLine } from "@/lib/gaps/findings-provenance"
import { CoverageComposition } from "@/components/gaps/CoverageComposition"
import type { Composition } from "@/lib/gaps/composition"
import { RecordStatusLabel } from "@/components/records/RecordStatusLabel"
import type { RecordStatusResult } from "@/lib/wallet/record-status"
import { englishDeferredFor, type EnglishTranslation } from "@/lib/wallet/english-translation"

interface Gap {
    id: string
    aiExplanation: string | null
    aiExplanationEl: string | null
    aiSuggestion: string | null
    aiSuggestionEl: string | null
    /** Evidence ladder: probable (AI) → confirmed (advisor) → validated. */
    validationState?: 'probable' | 'confirmed' | 'validated'
    definition: {
        title: string
        severity: string
    }
}

/** Which feature gate each blocked-analysis reason maps to. */
const LIMIT_REASON_TO_FEATURE: Record<"gap_limit" | "token_limit" | "feature_locked", FeatureKey> = {
    gap_limit: "advanced_gap_detection",
    token_limit: "token_topup",
    feature_locked: "full_ai_policy_analysis",
}

interface AnalysisCardProps {
    policyId: string
    gaps: Gap[]
    /** Agent viewing a customer's policy: offer "request consent" instead of the self-consent modal. */
    canRequestOwnerConsent?: boolean
    policyStatus?: string
    processingError?: { code?: string; message?: string } | null
    analysisPipeline?: {
        runId?: string
        status?: string
        missingSections?: string[]
        lastFailureCode?: string | null
        lastFailureAt?: string | null
        englishTranslation?: EnglishTranslation
    } | null
    /**
     * Whether the latest run translated its prose to English (B6). Callers
     * that pass `analysisPipeline` need not set it — it is read from there; the
     * agent customers page passes it alone, without switching on the
     * degraded-run UI that `analysisPipeline` drives.
     */
    englishTranslation?: EnglishTranslation | null
    /**
     * Deduped, Greek-titled report items (owner wallet view). When absent
     * (agent customers page) the legacy card list renders unchanged.
     */
    report?: {
        items: GapReportItem[]
        reportUnlocked: boolean
    }
    analysisAction?: ManualAnalysisAction
    /**
     * Advisor with write access on the agent customers page: show the
     * probable → confirmed action on each gap (evidence ladder). The owner
     * never sees this — confirmation MEANS "an advisor agrees".
     */
    canConfirmGaps?: boolean
    canHideGaps?: boolean
    /** Who is reading. An advisor is not told to ask their advisor, nor that the cover is theirs. */
    audience?: "policyholder" | "agent"
    gapAdvisor?: { relationshipId: string; name: string }
    /**
     * B0.3: which run the findings below come from, and whether the latest
     * attempt is that run — resolved to a sentence by the server page. Renders
     * above the list, with or without findings, so a failed latest attempt is
     * never mistaken for a clean one.
     */
    findingsProvenance?: ProvenanceLine | null
    /** B2: two lines, two denominators — rendered with the provenance, never without it. */
    composition?: Composition | null
    /** B1: the record status, rendered here where this card is the findings surface (agent side). */
    recordStatus?: RecordStatusResult | null
}

export function AnalysisCard({
    policyId,
    gaps,
    findingsProvenance = null,
    composition = null,
    recordStatus = null,
    canRequestOwnerConsent = false,
    policyStatus,
    processingError,
    analysisPipeline,
    englishTranslation = null,
    report,
    analysisAction = "run",
    canConfirmGaps = false,
    canHideGaps = false,
    audience = "policyholder",
    gapAdvisor,
}: AnalysisCardProps) {
    const [analyzing, setAnalyzing] = useState(false)
    const [runId, setRunId] = useState<string | null>(null)
    const [runStatus, setRunStatus] = useState<string>(policyStatus === "analyzing" ? "running" : "idle")
    const [runProgress, setRunProgress] = useState<number>(0)
    const [runStepLabel, setRunStepLabel] = useState<string | null>(null)
    const [runStepHint, setRunStepHint] = useState<string | null>(null)
    const [analysisError, setAnalysisError] = useState<string | null>(null)
    // Evidence ladder: which gap is mid-confirmation, and which confirmed this
    // session (optimistic chip flip without a refetch).
    const [confirmingGapId, setConfirmingGapId] = useState<string | null>(null)
    const [confirmedGapIds, setConfirmedGapIds] = useState<Set<string>>(new Set())
    const [analysisWarning, setAnalysisWarning] = useState<string | null>(null)
    const [missingArtifacts, setMissingArtifacts] = useState<string[]>([])
    const [lastCompletedRunId, setLastCompletedRunId] = useState<string | null>(null)
    const [retryingMissing, setRetryingMissing] = useState(false)
    const [ignoring, setIgnoring] = useState<string | null>(null)
    const [request, setRequest] = useState<{ gapId: string; relationshipId: string; name: string; finding: string } | null>(null)
    const [notifying, setNotifying] = useState<string | null>(null)
    const [gapLimitReached, setGapLimitReached] = useState(false)
    const [limitReason, setLimitReason] = useState<"gap_limit" | "token_limit" | "feature_locked">("gap_limit")
    const [agentUpgradeRequired, setAgentUpgradeRequired] = useState(false)
    const [consentModalOpen, setConsentModalOpen] = useState(false)
    const [showConsentRequest, setShowConsentRequest] = useState(false)
    const [requestingConsent, setRequestingConsent] = useState(false)
    // True once the viewer has granted consent this session; a second
    // AI_CONSENT_REQUIRED after that means the policy OWNER's consent is missing
    // (agent-view case) and re-prompting the viewer cannot resolve it.
    const [consentGranted, setConsentGranted] = useState(false)
    const router = useRouter()
    const { t, language } = useLanguage()
    const analysisTitle = t.analysis.title
    const plan = typeof analysisAction === "object" ? analysisAction.plan : null
    const canRun = analysisAction === "run"
    const stepsCopy = t.analysis.steps
    const statusCopy = t.analysis.status
    const errorCopy = t.analysis.errors
    const actionCopy = t.analysis.actions
    const stepLabels = useMemo(
        () => ({
            document_load_and_validation: stepsCopy.document_load_and_validation,
            metadata_extraction_and_verification: stepsCopy.metadata_extraction_and_verification,
            plain_language_translation: stepsCopy.plain_language_translation,
            coverage_mapping: stepsCopy.coverage_mapping,
            gap_detection: stepsCopy.gap_detection,
            savings_detection: stepsCopy.savings_detection,
            checklist_scoring_and_actions: stepsCopy.checklist_scoring_and_actions,
            persistence_and_finalize: stepsCopy.persistence_and_finalize,
        }),
        [stepsCopy.checklist_scoring_and_actions, stepsCopy.coverage_mapping, stepsCopy.document_load_and_validation, stepsCopy.gap_detection, stepsCopy.metadata_extraction_and_verification, stepsCopy.persistence_and_finalize, stepsCopy.plain_language_translation, stepsCopy.savings_detection]
    )

    const resolveErrorMessage = (code?: string | null, fallback?: string | null) => {
        const normalizedCode = String(code || "").toUpperCase()
        const normalizedFallback = String(fallback || "")
        // The document was read and carries no policy — not a read failure,
        // so it is named before the DOCUMENT/TIMEOUT matches below.
        if (normalizedCode.includes("INITIAL_EXTRACTION_USED")) return t.wallet.initialExtractionUsed
        if (normalizedCode.includes("EXTRACTION_EMPTY")) {
            return errorCopy.extractionEmpty
        }
        if (
            normalizedCode.includes("TOKEN_LIMIT_BLOCKED") ||
            normalizedFallback.includes("monthly_limit_reached") ||
            normalizedFallback.includes("insufficient_tokens")
        ) {
            return errorCopy.tokenLimit
        }
        // The extraction caps (lib/ai-spend): kept and told why, never generic.
        if (normalizedCode.includes("AI_DAILY_LIMIT")) {
            return errorCopy.dailyLimit
        }
        if (normalizedCode.includes("AI_UNAVAILABLE")) {
            return errorCopy.unavailable
        }
        if (normalizedCode.includes("TIMEOUT") || normalizedFallback.toLowerCase().includes("timeout")) {
            return errorCopy.timeout
        }
        if (normalizedCode.includes("SCHEMA")) {
            return errorCopy.schema
        }
        if (normalizedCode.includes("DOCUMENT")) {
            return errorCopy.document
        }
        if (normalizedCode.includes("AUTH")) {
            return errorCopy.auth
        }
        if (normalizedCode.includes("EXTERNAL_SERVICE")) {
            return errorCopy.unavailable
        }
        return errorCopy.generic
    }

    const resolveUserMessageKey = (messageKey?: string | null) => {
        if (!messageKey) return null
        if (messageKey === "analysis.errors.tokenLimit") return errorCopy.tokenLimit
        if (messageKey === "analysis.errors.extractionEmpty") return errorCopy.extractionEmpty
        if (messageKey === "analysis.errors.schema") return errorCopy.schema
        if (messageKey === "analysis.errors.document") return errorCopy.document
        if (messageKey === "analysis.errors.auth") return errorCopy.auth
        if (messageKey === "analysis.errors.timeout") return errorCopy.timeout
        if (messageKey === "analysis.status.completedWithWarnings") {
            return statusCopy.completedWithWarningsHint
        }
        return null
    }

    const missingArtifactLabels: Record<string, string> = {
        plain_language_summary: stepLabels.plain_language_translation,
        coverage_snapshot: stepLabels.coverage_mapping,
        coverage_map: stepLabels.coverage_mapping,
        gap_results: stepLabels.gap_detection,
        savings_opportunities: stepLabels.savings_detection,
        checklist_scores: stepLabels.checklist_scoring_and_actions,
        priority_actions: stepLabels.checklist_scoring_and_actions,
        translation: t.analysis.translationIncomplete,
    }

    const translationWarning = missingArtifacts.includes("translation")
    // B6: the run left the English side as the Greek text because the owner
    // reads Greek. Only an English viewer needs telling — and must be, or the
    // Greek prose below reads as a defect.
    const englishDeferred = englishDeferredFor(language, englishTranslation ?? analysisPipeline?.englishTranslation)

    const backgroundInProgress = policyStatus === "analyzing" && !runId && !analyzing
    const analysisInProgress = analyzing || runStatus === "queued" || runStatus === "running" || backgroundInProgress

    // Deduplicate gaps based on content
    const uniqueGaps = useMemo(() => {
        const seen = new Set();
        return gaps.filter(gap => {
            // Determine content based on language to ensure visual duplication is caught
            // But fundamentally duplication is about the gap concept, so title + explanation is a good key.
            // We use English explanation as fallback key if available to be stable across lang switches, 
            // but finding itself might be duplicated in DB.
            const explanation = gap.aiExplanation || gap.aiExplanationEl || '';
            const key = `${gap.definition.title}|${explanation}`;

            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }, [gaps]);

    useEffect(() => {
        if (backgroundInProgress && !analyzing) {
            setRunStatus("running")
            setRunStepLabel(statusCopy.background)
            setRunStepHint(statusCopy.backgroundHint)
            setRunProgress((prev) => (prev > 0 ? prev : 20))
        }
    }, [backgroundInProgress, analyzing, statusCopy.background, statusCopy.backgroundHint])

    useEffect(() => {
        if (!analysisInProgress && processingError) {
            setAnalysisWarning(null)
            setAnalysisError(resolveErrorMessage(processingError.code, processingError.message))
        }
    }, [analysisInProgress, processingError])

    useEffect(() => {
        if (analysisInProgress || !analysisPipeline) return
        const status = String(analysisPipeline.status || "")
        if (status === "completed_with_warnings") {
            const warningMessage = statusCopy.completedWithWarningsHint
            setAnalysisError(null)
            setAnalysisWarning(warningMessage)
            setMissingArtifacts(
                Array.isArray(analysisPipeline.missingSections)
                    ? analysisPipeline.missingSections
                    : []
            )
            setLastCompletedRunId(analysisPipeline.runId || null)
            setRunStatus(status)
        }
    }, [analysisInProgress, analysisPipeline, statusCopy.completedWithWarningsHint])

    const handleAnalyze = async () => {
        // Re-entrancy guard: this runs a metered AI job, so a double-fire costs
        // the user tokens twice. Guarding here covers EVERY call site (the
        // header button, both retry buttons, and the consent-modal callback)
        // rather than relying on each one remembering to disable itself.
        if (analysisInProgress || !canRun) return
        setAnalysisError(null)
        setAnalysisWarning(null)
        setMissingArtifacts([])
        setLastCompletedRunId(null)
        setAgentUpgradeRequired(false)
        setAnalyzing(true)
        setRunId(null)
        setRunStatus("queued")
        setRunProgress(5)
        setRunStepLabel(statusCopy.queued)
        setRunStepHint(statusCopy.starting)

        const toastId = toast.loading(t.toast.analysisStarting)
        let res
        try {
            res = await runPolicyAnalysis(policyId)
        } catch {
            setAnalyzing(false)
            setRunStatus("idle")
            toast.error(errorCopy.generic, { id: toastId })
            return
        }

        if ("error" in res && res.error) {
            setAnalyzing(false)
            setRunStatus("failed")

            if (res.error === "AI_CONSENT_REQUIRED") {
                toast.dismiss(toastId)
                if (canRequestOwnerConsent) {
                    // The viewer is an agent — they cannot consent for the data
                    // subject; offer to request the owner's consent instead.
                    setAnalysisError(t.common.aiConsentOwnerRequired)
                    setShowConsentRequest(true)
                } else if (consentGranted) {
                    setAnalysisError(t.common.aiConsentOwnerRequired)
                } else {
                    setRunStatus("idle")
                    setConsentModalOpen(true)
                }
                return
            }

            if (res.error === "AGENT_UPGRADE_REQUIRED") {
                // Agent on the free plan: manual re-analysis is a paid-plan
                // feature. Not the b2c UpgradeModal — that checkout targets
                // b2c plans; agents go to /agent/pricing.
                toast.dismiss(toastId)
                setRunStatus("idle")
                setAgentUpgradeRequired(true)
                return
            }

            if (res.error === "TOKEN_LIMIT_BLOCKED" || res.error === "LIMIT_REACHED" || res.error === "UPGRADE_REQUIRED") {
                setLimitReason(
                    res.error === "TOKEN_LIMIT_BLOCKED" ? "token_limit"
                        : res.error === "UPGRADE_REQUIRED" ? "feature_locked"
                            : "gap_limit"
                )
                setGapLimitReached(true)
                setRunStatus("idle")
                toast.dismiss(toastId)
                return
            }

            const friendly = resolveErrorMessage(res.error, res.error)
            setAnalysisError(friendly)
            toast.error(friendly, { id: toastId })
            return
        }

        if ("runId" in res && res.runId) {
            setRunId(res.runId)
            toast.success(t.toast.analysisStarted, { id: toastId })
        } else {
            setAnalyzing(false)
            setRunStatus("failed")
            setAnalysisError(errorCopy.generic)
            toast.error(errorCopy.generic, { id: toastId })
        }
    }

    const handleRetryMissing = async () => {
        if (!canRun || !lastCompletedRunId) return
        setRetryingMissing(true)
        setAnalysisError(null)
        setAnalysisWarning(null)
        setAgentUpgradeRequired(false)

        try {
            const response = await fetch(
                `/api/v1/policies/${policyId}/analysis-runs/${lastCompletedRunId}/retry-missing`,
                {
                    method: "POST",
                }
            )
            const payload = await response.json()
            if (!response.ok) {
                if (payload?.error?.code === "AGENT_UPGRADE_REQUIRED") {
                    setAgentUpgradeRequired(true)
                    return
                }
                const message = payload?.error?.message || payload?.message || null
                const friendly = resolveErrorMessage("RETRY_MISSING_FAILED", message) || statusCopy.retryFailed
                setAnalysisError(friendly)
                toast.error(friendly)
                return
            }

            const newRunId = payload?.data?.run_id
            if (newRunId) {
                setRunId(String(newRunId))
                setRunStatus("queued")
                setRunProgress(10)
                setRunStepLabel(statusCopy.queued)
                setRunStepHint(statusCopy.retryMissingHint)
                setAnalyzing(true)
                toast.success(statusCopy.retryMissingStarted)
                return
            }

            setAnalysisError(errorCopy.generic)
        } catch {
            setAnalysisError(errorCopy.generic)
        } finally {
            setRetryingMissing(false)
        }
    }

    useEffect(() => {
        if (!runId) return

        let cancelled = false

        const pollRun = async () => {
            // Skip while the tab is hidden — this fired every 2.5s regardless, so a
            // backgrounded phone kept polling the analysis endpoint indefinitely.
            // (The shared hooks/usePolling covers the wallet and upload pollers;
            // this effect's cancellation flag and ~20 dependencies make a full
            // migration riskier than the win, so it takes the guard in place.)
            if (typeof document !== "undefined" && document.hidden) return
            try {
                const response = await fetch(`/api/v1/policies/${policyId}/analysis-runs/${runId}`, {
                    method: "GET",
                    cache: "no-store",
                })

                if (!response.ok) {
                    throw new Error(`Run status fetch failed (${response.status})`)
                }

                const payload = await response.json()
                const run = payload?.data
                if (!run || cancelled) return

                const status = String(run.status || "running")
                const resolvedRunId = String(run.run_id || runId)
                setRunStatus(status)

                const steps = Array.isArray(run.steps) ? run.steps : []
                const latestByKey = new Map<string, any>()
                for (const step of steps) {
                    const existing = latestByKey.get(step.key)
                    if (!existing || Number(step.attempt || 0) >= Number(existing.attempt || 0)) {
                        latestByKey.set(step.key, step)
                    }
                }

                const latestSteps = Array.from(latestByKey.values())
                const runningStep = latestSteps.find((step) => step.status === "running" || step.status === "retrying")
                const completedSteps = latestSteps.filter((step) => step.status === "completed").length

                // Progress is the count of completed steps. The run's stored
                // success percentage used to be preferred here; it is a mean of
                // per-step heuristics in which the gap step counts model PROSE
                // entries, not checks — a fabricated number, and it renders
                // nowhere (PW-TRANSPARENCY-02 A1.2, checks-passed-not-rendered).
                const overallProgress = Math.round((completedSteps / 8) * 100)

                if (status === "queued") {
                    setRunProgress(10)
                    setRunStepLabel(statusCopy.queued)
                    setRunStepHint(statusCopy.starting)
                } else if (status === "running") {
                    setRunProgress(Math.max(12, Math.min(95, overallProgress || 0)))
                    if (runningStep?.key) {
                        setRunStepLabel(
                            stepLabels[runningStep.key as keyof typeof stepLabels] || statusCopy.inProgress
                        )
                    } else {
                        setRunStepLabel(statusCopy.inProgress)
                    }
                    setRunStepHint(runningStep?.log_message || statusCopy.inProgressHint)
                } else if (status === "completed") {
                    setRunProgress(100)
                    setRunStepLabel(statusCopy.completed)
                    setRunStepHint(statusCopy.completedHint)
                    setAnalyzing(false)
                    setRunId(null)
                    setLastCompletedRunId(resolvedRunId)
                    setAnalysisWarning(null)
                    setMissingArtifacts([])
                    toast.success(statusCopy.completed)
                    router.refresh()
                } else if (status === "completed_with_warnings") {
                    const warningMessage =
                        resolveUserMessageKey(run.final_user_message_key) ||
                        statusCopy.completedWithWarningsHint
                    const missing = Array.isArray(run.missing_artifacts)
                        ? (run.missing_artifacts as string[])
                        : []
                    setRunProgress(100)
                    setRunStepLabel(statusCopy.completedWithWarnings)
                    setRunStepHint(warningMessage)
                    setAnalyzing(false)
                    setRunId(null)
                    setLastCompletedRunId(resolvedRunId)
                    setAnalysisError(null)
                    setAnalysisWarning(warningMessage)
                    setMissingArtifacts(missing)
                    toast.warning(statusCopy.completedWithWarnings)
                    router.refresh()
                } else if (status === "blocked" || status === "failed") {
                    const message =
                        resolveUserMessageKey(run.final_user_message_key) ||
                        resolveErrorMessage(run.failure_code, run.failure_message)
                    setAnalysisError(message)
                    setAnalysisWarning(null)
                    setMissingArtifacts([])
                    setAnalyzing(false)
                    setRunId(null)
                    if (status === "blocked") {
                        setGapLimitReached(true)
                    } else {
                        toast.error(message)
                    }
                }
            } catch {
                if (!cancelled) {
                    setRunStepHint(statusCopy.stillProcessingHint)
                }
            }
        }

        // The shared schedule (2s → 5s → 10s) and the spec's five-minute cap
        // (§20.1): this used to be a fixed 2.5s setInterval that only a status
        // change could stop. On timeout the run continues server-side and the
        // policy_analyzed notification closes the loop; the card says so.
        const startedAt = Date.now()
        let timer: ReturnType<typeof setTimeout> | undefined
        const schedule = () => {
            if (cancelled) return
            const elapsed = Date.now() - startedAt
            if (elapsed >= ANALYSIS_POLL_TIMEOUT_MS) {
                setRunStepHint(statusCopy.pollTimeoutHint)
                return
            }
            timer = setTimeout(async () => {
                await pollRun()
                schedule()
            }, nextPollDelay(elapsed))
        }
        pollRun()
        schedule()
        const onVisible = () => { if (!document.hidden) void pollRun() }
        document.addEventListener("visibilitychange", onVisible)

        return () => {
            cancelled = true
            if (timer) clearTimeout(timer)
            document.removeEventListener("visibilitychange", onVisible)
        }
    }, [
        errorCopy.auth,
        errorCopy.document,
        errorCopy.generic,
        errorCopy.schema,
        errorCopy.timeout,
        errorCopy.tokenLimit,
        policyId,
        router,
        runId,
        statusCopy.completed,
        statusCopy.completedHint,
        statusCopy.completedWithWarnings,
        statusCopy.completedWithWarningsHint,
        statusCopy.inProgress,
        statusCopy.inProgressHint,
        statusCopy.pollTimeoutHint,
        statusCopy.queued,
        statusCopy.starting,
        stepLabels,
    ])

    const handleIgnore = async (gapId: string) => {
        setIgnoring(gapId)
        const res = await ignoreGap(gapId)
        setIgnoring(null)

        if (res.error) {
            toast.error(mapWalletErrorToMessage(res.error, t, "analysis"))
        } else {
            toast.success(actionCopy.hidden)
            router.refresh()
        }
    }

    // Report items may carry duplicateIds (DB-level twins under slug-spelling
    // variants) — hide the whole set or the twin resurfaces on refresh.
    const handleIgnoreMany = async (gapIds: string[]) => {
        if (gapIds.length === 0) return
        setIgnoring(gapIds[0])
        let error: string | null = null
        for (const gapId of gapIds) {
            const res = await ignoreGap(gapId)
            if (res.error) error = res.error
        }
        setIgnoring(null)

        if (error) {
            toast.error(mapWalletErrorToMessage(error, t, "analysis"))
        } else {
            toast.success(actionCopy.hidden)
            router.refresh()
        }
    }

    const requestQuestion = (gapId: string) => {
        const item = report?.items.find(entry => entry.id === gapId)
        if (!gapAdvisor || !item?.reportable) return
        setRequest({ ...gapAdvisor, gapId, finding: language === "el" ? item.content.titleEl : item.content.titleEn })
    }

    const sendQuestion = async () => {
        if (!request || notifying) return
        setNotifying(request.gapId)
        try {
            const res = await notifyAgentAboutGap(request.gapId, policyId, request.relationshipId)
            if (res.error) {
                toast.error(res.error === "GAP_REQUEST_CHANGED"
                    ? actionCopy.gapRequestChanged : actionCopy.gapRequestUnconfirmed)
                return
            }
            toast.success(res.reused ? actionCopy.gapRequestExists : actionCopy.agentNotified, {
                action: res.threadId ? {
                    label: actionCopy.openThread,
                    onClick: () => router.push(`/collaboration/threads/${res.threadId}`),
                } : undefined,
            })
        } catch {
            toast.error(actionCopy.gapRequestUnconfirmed)
        } finally {
            setNotifying(null)
            setRequest(null)
        }
    }

    return (
        <>
            {analysisError && !analysisInProgress && (
                /* OUTSIDE the analysis card on purpose. A failed run is not a
                   finding, and rendering it in the same register as the findings
                   put «Απαιτείται ενέργεια / Επανάληψη» directly above a
                   reassuring «Δεν εντοπίστηκαν ασφαλιστικά κενά» — an error and a
                   clean bill of health in one card. It is now a state block that
                   sits above the card and owns its own retry. */
                <div className="mb-4">
                    <div className="rounded-2xl border-2 border-amber-400/70 bg-amber-50 p-4 dark:border-amber-600/60 dark:bg-amber-950/25">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700 dark:text-amber-300" />
                            <div className="flex-1">
                                <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
                                    {statusCopy.attention}
                                </p>
                                <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/90">
                                    {analysisError}
                                </p>
                            </div>
                            {canRun && (showConsentRequest ? (
                                <button
                                    onClick={async () => {
                                        setRequestingConsent(true)
                                        const res = await requestAiConsent(policyId)
                                        if ("error" in res && res.error) {
                                            toast.error(mapWalletErrorToMessage(res.error, t, "generic"))
                                        } else if ("emailDelivered" in res && res.emailDelivered === false) {
                                            // The invite/notification exists but the email never
                                            // left — hand the agent the link instead of celebrating.
                                            const link = "inviteLink" in res ? res.inviteLink : undefined
                                            if (link) {
                                                navigator.clipboard?.writeText(link).catch(() => {})
                                                toast.warning(t.common.aiConsentEmailFailedLinkCopied)
                                            } else {
                                                toast.warning(t.common.aiConsentEmailFailed)
                                            }
                                            setShowConsentRequest(false)
                                            setAnalysisError(null)
                                        } else {
                                            toast.success(t.common.aiConsentRequestSent)
                                            setShowConsentRequest(false)
                                            setAnalysisError(null)
                                        }
                                        setRequestingConsent(false)
                                    }}
                                    disabled={requestingConsent}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/60 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-600/60 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900/80"
                                >
                                    {t.common.aiConsentRequestAction}
                                </button>
                            ) : (
                                <button
                                    onClick={handleAnalyze}
                                    disabled={analysisInProgress}
                                    className="pw-secondary-button border-amber-400/60 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
                                >
                                    <RefreshCw className={`h-3 w-3 ${analysisInProgress ? "animate-spin" : ""}`} />
                                    {statusCopy.retry}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl rounded-2xl shadow-lg border border-white/20 dark:border-slate-700/50 overflow-hidden transition-all duration-300 hover:shadow-xl">
            <div className="bg-primary p-5 flex flex-col items-start gap-4 sm:flex-row sm:justify-between sm:items-center">
                <div className="flex items-center gap-3 text-white">
                    <div className="w-10 h-10 shrink-0 rounded-xl bg-white/20 flex items-center justify-center">
                        <Sparkles className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className="text-lg font-semibold">{analysisTitle}</h2>
                        <p className="text-sm text-white/80 mt-0.5">{analysisAction === "document"
                            ? t.wallet.analysisDocumentNeeded
                            : plan ? t.wallet.analysisPlanNote.replace("{plan}", plan) : audience === "agent" ? t.wallet.analysisSubtitleAgent : t.wallet.analysisSubtitle}</p>
                    </div>
                </div>
                {plan && !analysisInProgress && (
                    <button type="button" className="pw-secondary-button-inverse min-h-11 shrink-0" onClick={() => {
                        setLimitReason("feature_locked")
                        setGapLimitReached(true)
                    }}>
                        {t.wallet.analysisPlanCta.replace("{plan}", plan)}
                    </button>
                )}
                {analysisAction === "document" && !analysisInProgress && (
                    <Link href={`/wallet/${policyId}?section=documents#documents`} className="pw-secondary-button-inverse min-h-11">
                        {t.wallet.documents}
                    </Link>
                )}
                {canRun && <button
                    onClick={handleAnalyze}
                    disabled={analysisInProgress}
                    // `-inverse`, NOT the plain class. This sits on `bg-primary`, a
                    // surface that is teal in BOTH themes, so the plain recipe's
                    // control border (--pw-border-control, black at 45%) is nearly
                    // invisible against it — measured 2.17:1, below 1.4.11's 3:1.
                    // The inverse variant carries the on-dark boundary, which is
                    // the same distinction tests/unit/always-dark-surfaces.test.ts
                    // exists to protect (its detector looks for hardcoded dark
                    // hexes and does not yet see `bg-primary`).
                    className="pw-secondary-button-inverse bg-white/35 backdrop-blur-sm"
                >
                    {analysisInProgress ? statusCopy.inProgress : t.analysis.runAnalysis}
                </button>}
            </div>
            {/* Agent on the free plan hit the paid-only manual re-analysis
                gate — upsell the AGENT plans (not the b2c UpgradeModal). */}
            {agentUpgradeRequired && !analysisInProgress && (
                <div className="px-6 pt-5">
                    <div className="rounded-xl border border-amber-200 bg-status-warning-tint/60 p-4 dark:border-amber-900/40">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-status-warning" />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-status-warning">
                                    {t.analysis.errors.agentUpgradeRequired}
                                </p>
                                <p className="mt-1 text-xs text-status-warning">
                                    {t.analysis.errors.agentUpgradeRequiredHint}
                                </p>
                                <Link
                                    href="/agent/pricing"
                                    className="mt-3 inline-flex rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
                                >
                                    {t.analysis.actions.viewAgentPlans}
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {analysisInProgress && (
                <div className="px-6 pt-5">
                    <div className="rounded-xl border border-primary/25 bg-primary-tint p-4 dark:border-primary/35">
                        <div className="flex items-start gap-3">
                            <Loader2 className="mt-0.5 h-4 w-4 animate-spin text-primary dark:text-mint" />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-status-success">
                                    {runStepLabel || statusCopy.inProgress}
                                </p>
                                <p className="mt-1 text-xs text-status-success/85">
                                    {runStepHint || statusCopy.autoRefreshHint}
                                </p>
                            </div>
                            <span className="text-xs font-bold text-status-success">
                                {runProgress}%
                            </span>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#F1F5F9] dark:bg-white/10">
                            <div
                                className="h-full rounded-full bg-primary transition-all duration-500"
                                style={{ width: `${Math.max(8, Math.min(100, runProgress))}%` }}
                            />
                        </div>
                    </div>
                </div>
            )}
            {analysisWarning && !analysisInProgress && (
                <div className="px-6 pt-5">
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-950/20">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700 dark:text-amber-300" />
                            <div className="flex-1">
                                <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
                                    {statusCopy.completedWithWarnings}
                                </p>
                                <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/90">
                                    {analysisWarning}
                                </p>
                                {missingArtifacts.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {missingArtifacts.map((artifact) => (
                                            <span
                                                key={artifact}
                                                className="rounded-full border border-amber-300/70 bg-white px-2 py-0.5 text-kicker font-bold text-amber-900 dark:border-amber-600/70 dark:bg-amber-900/40 dark:text-amber-100"
                                            >
                                                {missingArtifactLabels[artifact as keyof typeof missingArtifactLabels] || actionCopy.unknownSection}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {canRun && <div className="flex flex-wrap gap-2">
                                {lastCompletedRunId && (
                                    <button
                                        onClick={handleRetryMissing}
                                        disabled={retryingMissing}
                                        className="pw-secondary-button border-amber-400/60 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
                                    >
                                        <RefreshCw className="h-3 w-3" />
                                        {retryingMissing
                                            ? statusCopy.retrying
                                            : statusCopy.retryMissing}
                                    </button>
                                )}
                                <button
                                    onClick={handleAnalyze}
                                    disabled={analysisInProgress || retryingMissing}
                                    className="pw-secondary-button border-amber-400/60 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
                                >
                                    <RefreshCw className={`h-3 w-3 ${analysisInProgress ? "animate-spin" : ""}`} />
                                    {statusCopy.retryFull || statusCopy.retry}
                                </button>
                            </div>}
                        </div>
                    </div>
                </div>
            )}
            {translationWarning && !analysisInProgress && (
                <div className="px-6 pt-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700/60 dark:bg-slate-800/40">
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-semibold">{t.analysis.translationIncomplete}:</span>{" "}
                            {t.analysis.translationIncompleteHint}
                        </p>
                    </div>
                </div>
            )}
            {englishDeferred && !translationWarning && !analysisInProgress && (
                <div className="px-6 pt-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700/60 dark:bg-slate-800/40">
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-semibold">{t.analysis.translationDeferred}:</span>{" "}
                            {t.analysis.translationDeferredHint}
                        </p>
                    </div>
                </div>
            )}
            <div className="p-6">
                {/* The findings below were produced by an EARLIER run when the
                    latest one failed. Saying so on the findings is the other half
                    of moving the failure out of this card: without it, "no gaps
                    found" reads as the verdict of the analysis that just broke. */}
                {analysisError && !analysisInProgress && (
                    <p className="mb-4 rounded-xl border border-black/10 bg-black/[0.03] px-3 py-2 text-xs leading-relaxed text-black/70 dark:border-white/15 dark:bg-white/5 dark:text-white/70">
                        {t.wallet.policyDetailsPage.analysisFindingsStale}
                    </p>
                )}
                {recordStatus && <RecordStatusLabel result={recordStatus} copy={t.recordStatus} className="mb-3" />}
                {findingsProvenance && <FindingsProvenanceLine line={findingsProvenance} className="mb-4" />}
                {composition && <CoverageComposition composition={composition} copy={t.composition} className="mb-4" afterProvenance={Boolean(findingsProvenance)} />}
                {report && report.items.length > 0 ? (
                    <>
                        <GapReportList
                            items={report.items}
                            policyId={policyId}
                            reportUnlocked={report.reportUnlocked}
                            lang={language === "el" ? "el" : "en"}
                            copy={{
                                ...t.analysis.report,
                                recommendation: t.analysis.recommendation,
                                hide: actionCopy.hide,
                                sending: actionCopy.sending,
                                notifyAgent: actionCopy.askAboutGap,
                            }}
                            onIgnore={canHideGaps ? handleIgnoreMany : undefined}
                            onNotify={gapAdvisor ? requestQuestion : undefined}
                            ignoringId={ignoring}
                            notifyingId={notifying}
                        />
                        <AiDisclaimer />
                    </>
                ) : uniqueGaps.length === 0 || report ? (
                    missingArtifacts.includes("gap_results") ? (
                        <div className="text-center py-8">
                            <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-4">
                                <HelpCircle className="w-8 h-8 text-slate-500 dark:text-slate-400" />
                            </div>
                            <p className="text-sm text-slate-700 dark:text-slate-300 font-semibold mb-2">
                                {t.analysis.gapCheckIncomplete}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {t.analysis.gapCheckIncompleteHint}
                            </p>
                        </div>
                    ) : analysisError && !analysisInProgress ? (
                        /* NO NEGATIVE FINDING WHEN THE RUN DID NOT COMPLETE.
                        
                           «Δεν εντοπίστηκαν ασφαλιστικά κενά» is an affirmative
                           claim about the policy — and the run that would have
                           produced findings failed, so nothing was checked. The
                           page said "no gaps found" directly beneath its own
                           failure banner: the most reassuring sentence on the
                           page, asserted from the absence of a look. */
                        <div className="text-center py-8">
                            <div className="w-16 h-16 rounded-2xl bg-black/5 dark:bg-white/10 flex items-center justify-center mx-auto mb-4">
                                <HelpCircle className="w-8 h-8 text-black/45 dark:text-white/45" />
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-400 font-semibold mb-2">
                                {t.wallet.policyDetailsPage.analysisNoFindingUnavailable}
                            </p>
                        </div>
                    ) : findingsProvenance?.state === "unassessed" ? (
                    /* B1.5: NO CHECK IS AUTHORED FOR THIS BRANCH. Zero findings here
                       is not a result — nothing was asked — so the card must not
                       read «no gaps». It says nothing was assessed, in words
                       distinct from the missing-data and failed states. */
                    <div className="text-center py-8" data-assessment-state="unauthored">
                        <div className="w-16 h-16 rounded-2xl bg-black/5 dark:bg-white/10 flex items-center justify-center mx-auto mb-4">
                            <HelpCircle className="w-8 h-8 text-black/45 dark:text-white/45" />
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300 font-semibold mb-2">
                            {t.analysis.unassessedTitle}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.analysis.unassessedHint}
                        </p>
                    </div>
                    ) : composition ? null : (
                    <div className="text-center py-8">
                        <div className="w-16 h-16 rounded-2xl bg-primary-soft flex items-center justify-center mx-auto mb-4">
                            <Sparkles className="w-8 h-8 text-primary dark:text-mint" />
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-400 font-semibold mb-2">
                            {t.analysis.noGaps}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.wallet.runAnalysisDesc}
                        </p>
                    </div>
                    )
                ) : (
                    <div className="space-y-4">
                        {uniqueGaps.map((gap) => {
                            const explanation = language === 'el' ? (gap.aiExplanationEl || gap.aiExplanation) : gap.aiExplanation
                            const suggestion = language === 'el' ? (gap.aiSuggestionEl || gap.aiSuggestion) : gap.aiSuggestion
                            // Evidence ladder chip + advisor confirm action.
                            const gapValidation = confirmedGapIds.has(gap.id)
                                ? 'confirmed'
                                : (gap.validationState ?? 'probable')
                            const validationLabel = t.analysis.report.validationChip[gapValidation]

                            // Neutral styling, matching the canonical GapCard ("neutral by
                            // design — severity values are unvalidated"): every gap was
                            // rendered in alarming red regardless of its severity, so a
                            // low-severity finding looked as critical as an uninsured
                            // compulsory line — over-alarming and losing the priority signal.
                            // The recommendation keeps its soft amber highlight.
                            return (
                                <div key={gap.id} className="bg-white dark:bg-white/5 p-5 rounded-xl border border-black/10 dark:border-white/15 transition-all duration-300 hover:shadow-md">
                                    <div className="flex gap-4">
                                        <div className="shrink-0">
                                            <div className="w-10 h-10 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center">
                                                <AlertTriangle className="w-5 h-5 text-muted-foreground" />
                                            </div>
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex justify-between items-start">
                                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                                    <h4 className="font-bold text-foreground text-sm">
                                                        {gap.definition.title || t.analysis.gapDetected}
                                                    </h4>
                                                    <span
                                                        className={
                                                            gapValidation === 'probable'
                                                                ? "rounded-full border border-black/10 bg-black/[0.04] px-2 py-0.5 text-kicker font-bold uppercase tracking-wider text-black/55 dark:border-white/15 dark:bg-white/10 dark:text-white/60"
                                                                : "rounded-full border border-primary/25 bg-primary/5 px-2 py-0.5 text-kicker font-bold uppercase tracking-wider text-primary/90 dark:border-primary/30 dark:bg-primary/10 dark:text-mint/90"
                                                        }
                                                    >
                                                        {validationLabel}
                                                    </span>
                                                </div>

                                                <div className="flex gap-2">
                                                    {canConfirmGaps && gapValidation === 'probable' && (
                                                        <button
                                                            onClick={async () => {
                                                                setConfirmingGapId(gap.id)
                                                                const res = await confirmGap(gap.id)
                                                                setConfirmingGapId(null)
                                                                if (res && 'success' in res && res.success) {
                                                                    setConfirmedGapIds((prev) => new Set(prev).add(gap.id))
                                                                }
                                                            }}
                                                            disabled={confirmingGapId === gap.id}
                                                            className="rounded-lg border border-primary/30 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50 dark:border-primary/35 dark:text-mint dark:hover:bg-primary/10"
                                                        >
                                                            {confirmingGapId === gap.id
                                                                ? t.analysis.report.validationConfirming
                                                                : t.analysis.report.validationConfirmCta}
                                                        </button>
                                                    )}
                                                    {canHideGaps && <button
                                                        onClick={() => handleIgnore(gap.id)}
                                                        disabled={ignoring === gap.id}
                                                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-white/50 hover:text-slate-600 dark:hover:bg-slate-800/50 dark:hover:text-slate-300 transition-colors"
                                                        title={actionCopy.hide}
                                                    >
                                                        <EyeOff className="w-4 h-4" />
                                                    </button>}
                                                </div>
                                            </div>

                                            {explanation && <p className="text-sm text-black/70 dark:text-white/75 leading-relaxed mb-3">
                                                {explanation}
                                            </p>}

                                            {/* A box titled «recommendation» with nothing in it said the analysis had one. */}
                                            {suggestion && <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 p-3 rounded-lg mb-4">
                                                <div className="flex items-start gap-2">
                                                    <Lightbulb className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                                                    <div>
                                                        <p className="text-xs font-bold text-amber-900 dark:text-amber-100 mb-1">
                                                            {t.analysis.recommendation}
                                                        </p>
                                                        <p className="text-xs text-amber-800 dark:text-amber-200">
                                                            {suggestion}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
                {!report && uniqueGaps.length > 0 && <AiDisclaimer audience={audience} />}
            </div>
            {/* Standard context-aware checkout (billing toggle + trial line;
                returnTo falls back to the current pathname) — replaced the
                legacy LimitReachedModal at this blocked-analysis moment. */}
            <UpgradeModal
                isOpen={gapLimitReached}
                onClose={() => setGapLimitReached(false)}
                featureKey={LIMIT_REASON_TO_FEATURE[limitReason]}
                triggerSource={`analysis_${limitReason}`}
            />
            {request && <ConfirmDialog
                open
                onOpenChange={open => { if (!open) setRequest(null) }}
                title={actionCopy.confirmGapRequest}
                description={<div className="space-y-2 [overflow-wrap:anywhere]">
                    <p>{actionCopy.recipient} · <strong>{request.name}</strong></p>
                    <p className="font-semibold">{request.finding}</p>
                    <p>{actionCopy.gapRequestEffect}</p>
                </div>}
                confirmLabel={actionCopy.sendGapRequest}
                onConfirm={sendQuestion}
            />}
            <AiConsentModal
                isOpen={consentModalOpen}
                onClose={() => setConsentModalOpen(false)}
                onConsented={() => {
                    setConsentGranted(true)
                    setConsentModalOpen(false)
                    handleAnalyze()
                }}
                source="wallet_analysis_card"
            />
        </div>
        </>
    )
}
