"use client"

import React, { useState, useTransition, useRef, useCallback } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { toast } from "sonner"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createPolicy, getPolicyAnalysisStatus, getPolicyReviewData, retryPolicyAnalysis, runPolicyAnalysis } from "@/app/(protected)/wallet/actions"
import { getBranchIcon } from "@/lib/insurance/branch-icons"
import { formatCurrency, formatDate, formatFileSize } from "@/lib/i18n/format"
import { displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { hasRecordedPremium } from "@/lib/wallet/premium-footprint"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { Skeleton } from "@/components/ui/skeleton"
import { AiConsentModal } from "@/components/ui/AiConsentModal"
import { ConsentDeclinedNotice } from "@/components/wallet/ConsentDeclinedNotice"
import { UploadDropzone } from "@/components/ui/UploadDropzone"
import { UpgradeModal } from "@/components/monetization/UpgradeModal"
import type { PolicyReviewData } from "@/lib/wallet/policy-review"
import { PolicyCapacityNotice } from "@/components/wallet/PolicyCapacityNotice"
import { capacityState, type PolicyCapacity } from "@/lib/wallet/policy-capacity"
import { ANALYSIS_POLL_TIMEOUT_MS, usePolling } from "@/hooks/usePolling"
import {
    UploadCloud,
    FileText,
    Shield,
    Hash,
    Check,
    X,
    Loader2,
    ArrowLeft,
    BadgeCheck,
    Pencil,
    Sparkles,
    AlertTriangle,
    RefreshCw,
    Camera,
    Share2,
    Search,
    UserPlus,
} from 'lucide-react'
import { acceptAttribute } from "@/lib/security/file-upload"

interface AddPolicyClientProps {
    initialExtraction?: import("@/lib/ai-spend/initial-extraction").InitialExtraction
    manual?: boolean
    insurers: { id: string, name: string }[]
    types: { id: string, name: string, slug: string }[]
    hasAiConsent: boolean
    /**
     * The plan's room, from `canUserAddPolicy` on the server — the same call
     * createPolicy refuses on. Stated before a file is chosen; at the limit the
     * dropzone is withheld (journeys audit B4). Absent = not known, as before.
     */
    policyCapacity?: PolicyCapacity | null
    /**
     * Is there a live advisor relationship at all? Without one the success
     * screen's «share with your advisor» led nowhere; it offers «connect your
     * advisor» instead (B3). Absent = assume there is, as before.
     */
    hasAdvisor?: boolean
    /**
     * Whether the deep analysis can run for this person (`deepAnalysisAvailableFor`,
     * the orchestrator's own inputs). False: the success screen's primary door is
     * the policy, never a paywalled «Κατανόηση ασφαλιστηρίου» (A5).
     */
    deepAnalysisAvailable: boolean
    /** The plan that includes the deep check, by display name (`deepAnalysisPlanName`). */
    deepAnalysisPlan: string
}

type Phase = 'form' | 'reviewing'

/**
 * How many files one submission may carry. The FIRST is the policy: it is the
 * one the document gate must pass and the one the analysis reads. The rest are
 * attached afterwards through the documents route (gated too, as attachments).
 * Three, not twenty: the action body carries the file now, and a stack of
 * scans is not what «add a policy» is for.
 */
const MAX_ADD_POLICY_FILES = 3

/** The document gate's verdict, as createPolicy returns it. Nothing was stored. */
type GateVerdict = {
    status: 'rejected' | 'requires_review'
    code: string
    documentType?: string
    documentKind?: string
    detectedBranch?: string | null
    declaredBranch?: string | null
    resolvable?: boolean
    existingPolicyId?: string
}

function fill(template: string, vars: Record<string, string>): string {
    return template.replace(/\{(\w+)\}/g, (_m, key: string) => vars[key] ?? '')
}

export function AddPolicyClient({ initialExtraction, manual: requestedManual = false, insurers, types, hasAiConsent, policyCapacity = null, hasAdvisor = true, deepAnalysisAvailable, deepAnalysisPlan }: AddPolicyClientProps) {
    const { t, language } = useLanguage()
    const uploadBlocked = initialExtraction === "used" || initialExtraction === "unavailable"
    const manual = requestedManual || uploadBlocked
    const locale = language === 'el' ? 'el' : 'en'
    const router = useRouter()
    const [startDate, setStartDate] = useState("")
    const [isPending, startTransition] = useTransition()
    const [selectedFiles, setSelectedFiles] = useState<File[]>([])
    // Spec v2 §10.2 step 1: the type is a tile, not a <select>. A hidden input
    // carries it in the same FormData the gate's «change type» resubmits.
    const [selectedBranch, setSelectedBranch] = useState<string>('')
    const [analysing, setAnalysing] = useState(false)
    const [analysisUpgradeOpen, setAnalysisUpgradeOpen] = useState(false)
    // Inline field errors. These were toast-only: the message named a problem
    // but pointed at no field, and vanished when the toast timed out.
    const [fieldErrors, setFieldErrors] = useState<{ files?: string; lineOfBusiness?: string }>({})
    const formCopy = t.wallet.addPolicyForm
    // The document gate's verdict on the last submission — the file was not a
    // policy, or not the type selected, or needs one confirmation. Rendered
    // where the person is (above the dropzone), with the actions the verdict
    // allows; the same FormData is kept so «change type» / «continue» resubmit.
    const [gate, setGate] = useState<GateVerdict | null>(null)
    const lastFormDataRef = useRef<FormData | null>(null)

    // AI-processing consent (GDPR): analysis starts in the background right after
    // createPolicy, so consent must be captured before the form is submitted.
    const [aiConsent, setAiConsent] = useState(hasAiConsent)
    const [consentModalOpen, setConsentModalOpen] = useState(false)
    const [consentDeclined, setConsentDeclined] = useState(false)
    const pendingFormDataRef = useRef<FormData | null>(null)

    // Policy-limit upgrade modal (Trigger A — Free has one policy slot)
    const [limitModalOpen, setLimitModalOpen] = useState(false)
    // The plan is full — known from the server before any file is chosen, or
    // learned from createPolicy's refusal (a race with another upload).
    const [capacity, setCapacity] = useState<PolicyCapacity | null>(policyCapacity)
    const planFull = capacityState(capacity)?.kind === "full"
    // Once a file is chosen the page is about sending it: the dropzone shrinks
    // so the submit button is on the screen, not two swipes below it.
    const fileChosen = selectedFiles.length > 0

    // Review phase state
    const [phase, setPhase] = useState<Phase>('form')
    const [createdPolicyId, setCreatedPolicyId] = useState<string | null>(null)
    const [reviewData, setReviewData] = useState<PolicyReviewData | null>(null)
    // Re-analysis is a metered AI job — without this the retry button stayed
    // live during the round-trip and a second click billed the user twice.
    const [retryingAnalysis, setRetryingAnalysis] = useState(false)
    // The upload was thrown away because the analysis failed technically.
    const [discarded, setDiscarded] = useState(false)
    const [pause, setPause] = useState<"connection" | "session" | "delay" | null>(null)
    const [freeAttemptUsed, setFreeAttemptUsed] = useState(false)
    const checking = useRef(false)
    const reviewHeading = useRef<HTMLHeadingElement>(null)
    React.useEffect(() => {
        if (phase === "reviewing") reviewHeading.current?.focus()
    }, [phase])

    const removeFile = (index: number) => {
        setSelectedFiles(files => files.filter((_, i) => i !== index))
    }

    // Submit — now transitions to review phase instead of navigating away
    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const formData = new FormData(e.currentTarget)

        const nextErrors: { files?: string; lineOfBusiness?: string } = {}
        if (!manual && selectedFiles.length === 0) nextErrors.files = formCopy.uploadDocumentRequired
        setFieldErrors(nextErrors)

        if (Object.keys(nextErrors).length > 0) {
            // Toast stays for discoverability when the field is off-screen; the
            // inline message beside the field is the durable one.
            toast.error(nextErrors.files ?? nextErrors.lineOfBusiness!)
            document.getElementById(nextErrors.files ? "add-policy-files-error" : "add-lineOfBusiness")?.scrollIntoView({ block: "center", behavior: "smooth" })
            return
        }

        // Identity and dates stay empty when the person left them empty: the
        // server mints the placeholders the extraction will replace
        // (lib/wallet/policy-identity.ts). The client used to mint them here.

        if (!manual && !aiConsent) {
            pendingFormDataRef.current = formData
            setConsentModalOpen(true)
            return
        }

        submitPolicy(formData)
    }

    const submitPolicy = (formData: FormData, options: { branchConfirmed?: boolean } = {}) => {
        startTransition(async () => {
            try {
                // The FIRST file travels IN the action, so the server validates
                // the bytes and runs the document gate against the selected
                // type BEFORE anything is stored or any model reads it. The
                // browser used to upload every file straight into the bucket
                // and the action then committed a policy for whatever landed.
                formData.delete("files")
                formData.delete("file")
                formData.delete("branchConfirmed")
                const [primary, ...attachments] = selectedFiles
                if (primary) formData.set("file", primary)
                if (options.branchConfirmed) formData.set("branchConfirmed", "true")
                lastFormDataRef.current = formData

                const result = await createPolicy(formData)
                if ('error' in result) {
                    if (result.error === "POLICY_LIMIT_REACHED") {
                        // Natural upgrade moment — show the plan prompt instead
                        // of a dead-end error toast, and from now on say the
                        // plan is full where the dropzone was.
                        if (capacity?.limit != null) setCapacity({ used: capacity.limit, limit: capacity.limit })
                        setLimitModalOpen(true)
                        return
                    }
                    // Any verdict from the document gate — a refused file type,
                    // a non-insurance document, a hold — renders as the card.
                    if ('gate' in result && result.gate) {
                        setGate(result.gate as GateVerdict)
                        document.getElementById("add-policy-gate")?.scrollIntoView({ block: "center", behavior: "smooth" })
                        return
                    }
                    if (result.error === "SESSION_EXPIRED") {
                        // Back to this page after signing in (journeys audit B11).
                        toast.error(mapWalletErrorToMessage(result.error, t, "addPolicy"), {
                            action: {
                                label: t.wallet.errors.sessionExpiredCta,
                                onClick: () => router.push(`/auth/signin?callbackUrl=${encodeURIComponent("/wallet/add")}`),
                            },
                        })
                        return
                    }
                    toast.error(mapWalletErrorToMessage(result.error, t, "addPolicy"))
                    return
                }
                setGate(null)
                if (result.policyId && primary) {
                    // Supporting files join the policy one by one through the
                    // documents route, which gates each as an attachment. A
                    // refused attachment never blocks the policy that exists.
                    let skipped = 0
                    for (const extra of attachments) {
                        try {
                            const body = new FormData()
                            body.append("file", extra)
                            const response = await fetch(`/api/v1/policies/${result.policyId}/documents`, { method: "POST", body })
                            if (!response.ok) skipped++
                        } catch {
                            skipped++
                        }
                    }
                    if (skipped > 0) toast.warning(fill(formCopy.attachmentsSkipped, { count: String(skipped) }))
                    setCreatedPolicyId(result.policyId)
                    setPhase('reviewing')
                } else {
                    toast.success(formCopy.addSuccess)
                    router.push("/wallet")
                }
            } catch (error: any) {
                console.error(error)
                const message = String(error?.message || error)
                toast.error(mapWalletErrorToMessage(message, t, "addPolicy"))
            }
        })
    }

    /** «Change type to X»: the gate named the family it read; resubmit as that. */
    const resubmitAs = (branch: string) => {
        const formData = lastFormDataRef.current
        if (!formData) return
        formData.set("lineOfBusiness", branch)
        setSelectedBranch(branch)
        setGate(null)
        submitPolicy(formData)
    }

    /** «Continue as declared»: the hold was one the person may resolve. */
    const resubmitConfirmed = () => {
        const formData = lastFormDataRef.current
        if (!formData) return
        setGate(null)
        submitPolicy(formData, { branchConfirmed: true })
    }

    const branchLabel = (id: string | null | undefined): string =>
        id ? ((t.policyTypes as Record<string, string>)[id] ?? id) : ''

    // The gate's copy is the ONE block every upload surface shares
    // (wallet.batchUpload.failures), with the labels filled in.
    const gateCopy = (() => {
        if (!gate) return null
        const failures = t.wallet.batchUpload.failures as Record<string, { title: string; detail: string; action: string }>
        const entry = failures[gate.code] ?? failures.UNKNOWN_ERROR
        const kinds = t.wallet.batchUpload.documentKinds as Record<string, string>
        const vars = {
            kind: kinds[gate.documentKind ?? ''] ?? kinds.other,
            detected: branchLabel(gate.detectedBranch),
            declared: branchLabel(gate.declaredBranch),
        }
        return { title: entry.title, detail: fill(entry.detail, vars), action: fill(entry.action, vars) }
    })()

    // Poll the LIGHTWEIGHT status endpoint; fetch the full review payload
    // exactly once, on the terminal transition. The old loop fetched the
    // whole review payload (entire acordData) every few seconds just to read
    // `status` — ~45 heavy calls per analysis.
    const pollReviewData = useCallback(async () => {
        if (!createdPolicyId || checking.current) return
        checking.current = true
        const handleError = (reason: string) => {
            if (reason === "Not found") setDiscarded(true)
            else setPause(reason === "Unauthorized" ? "session" : "connection")
        }
        try {
            const probe = await getPolicyAnalysisStatus(createdPolicyId)
            if (initialExtraction !== undefined && probe.initialClaimed) setFreeAttemptUsed(true)
            if ("error" in probe) return handleError(probe.error)
            if (probe.status === "analyzing") return

            const data = await getPolicyReviewData(createdPolicyId)
            if ("error" in data) return handleError(data.error)
            if (data.status !== "analyzing") setReviewData(data as PolicyReviewData)
        } catch {
            setPause("connection")
        } finally {
            checking.current = false
        }
    }, [createdPolicyId, initialExtraction])

    usePolling(pollReviewData, {
        enabled: phase === "reviewing" && Boolean(createdPolicyId) && !reviewData && !discarded && !pause,
        timeoutMs: ANALYSIS_POLL_TIMEOUT_MS,
        onTimeout: () => setPause("delay"),
    })

    /** Step 5 «Analyse coverage»: the deep run, then the policy page. */
    const analyseCoverage = async () => {
        if (!createdPolicyId || analysing) return
        // Upload can already have completed the deep run by the time the
        // review appears. Opening the results must not spend another run.
        if (reviewData?.analysisComplete) {
            router.push(`/wallet/${createdPolicyId}?section=coverage#coverage`)
            return
        }
        setAnalysing(true)
        try {
            const result = await runPolicyAnalysis(createdPolicyId)
            if (result.error) {
                if (result.error === 'UPGRADE_REQUIRED') { setAnalysisUpgradeOpen(true); return }
                toast.error(mapWalletErrorToMessage(result.error, t, 'analysis'))
                return
            }
            toast.success(t.toast.analysisStarted)
            router.push(`/wallet/${createdPolicyId}`)
        } finally {
            setAnalysing(false)
        }
    }

    const reviewCopy = t.wallet.review

    // KEEP-AND-INFORM: the run never started for a reason the customer can act
    // on, so say which one — in their language, never the internal code. Falls
    // back to the generic "did not complete" for a technical failure that kept
    // the policy (one with a user-typed insurer or number).
    const blockedCopy = ((): { title: string; hint: string } => {
        switch (reviewData?.processingErrorCode) {
            case 'INITIAL_EXTRACTION_USED':
                return { title: reviewCopy.blockedTokenLimit, hint: t.wallet.initialExtractionUsed }
            case 'TOKEN_LIMIT_BLOCKED':
                return { title: reviewCopy.blockedTokenLimit, hint: reviewCopy.blockedTokenLimitHint }
            case 'AI_CONSENT_REQUIRED':
                return { title: reviewCopy.blockedConsent, hint: reviewCopy.blockedConsentHint }
            case 'ANALYSIS_NOT_PERMITTED':
                return { title: reviewCopy.blockedNotPermitted, hint: reviewCopy.blockedNotPermittedHint }
            // The extraction caps (lib/ai-spend): the daily reading cap, and
            // the platform pausing unpaid AI work. Both clear on their own.
            case 'AI_DAILY_LIMIT':
                return { title: reviewCopy.blockedDailyLimit, hint: reviewCopy.blockedDailyLimitHint }
            case 'AI_UNAVAILABLE':
                return { title: reviewCopy.blockedUnavailable, hint: reviewCopy.blockedUnavailableHint }
            // The document was read and is not a policy: kept, and the person
            // is told to check the file (lib/wallet/unread-policy.ts).
            case 'EXTRACTION_EMPTY':
                return { title: reviewCopy.blockedExtractionEmpty, hint: reviewCopy.blockedExtractionEmptyHint }
            default:
                return {
                    title: reviewCopy.analysisNotCompleted,
                    hint: reviewCopy.analysisNotCompletedHint,
                }
        }
    })()

    // ─────────────────── POST-UPLOAD PROCESSING SCREEN ───────────────────
    // With a live advisor relationship the policy can be shared; without one,
    // «share» led nowhere, so the same slot offers connecting one (B3). Used
    // on both success paths (deep analysis in the plan, or not — A5).
    const advisorAction = hasAdvisor ? (
        <button
            type="button"
            onClick={() => router.push(`/wallet/${createdPolicyId}#agent`)}
            className="pw-soft-button w-full"
        >
            <Share2 className="w-4 h-4" />
            {t.wallet.shareWithAgent}
        </button>
    ) : (
        <button
            type="button"
            onClick={() => router.push("/agent")}
            className="pw-soft-button w-full"
        >
            <UserPlus className="w-4 h-4" />
            {t.wallet.connectAdvisor}
        </button>
    )

    if (phase === 'reviewing') {
        return (
            <div className="mx-auto max-w-3xl px-4 py-5">
                <h1 className="mb-4 text-xl font-semibold text-foreground" tabIndex={-1} ref={reviewHeading}>
                    {t.wallet.addPolicy}
                </h1>
                <div className="pw-card pw-pad">
                    <div>

                        {discarded ? (
                            /* ── Discarded State ──
                               The analysis failed technically and the upload was
                               removed, so there is no policy to retry, edit or
                               skip to. Saying so beats a policy in the wallet
                               with placeholder values where its insurer should
                               be. */
                            <div className="space-y-4">
                                <div className="flex flex-col items-center gap-4 py-4">
                                    <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                                        <AlertTriangle className="w-7 h-7 text-amber-500" />
                                    </div>
                                    <div role="status" className="text-center">
                                        <p className="text-base font-semibold text-foreground">
                                            {reviewCopy.discardedTitle}
                                        </p>
                                        <p className="mt-2 text-sm text-muted-foreground">
                                            {freeAttemptUsed ? reviewCopy.discardedFree : reviewCopy.discardedHint}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-3 pt-4">
                                    {!freeAttemptUsed && <button
                                        type="button"
                                        onClick={() => {
                                            setDiscarded(false)
                                            setCreatedPolicyId(null)
                                            setReviewData(null)
                                            setSelectedFiles([])
                                            setPhase('form')
                                        }}
                                        className="w-full bg-primary hover:bg-primary-hover text-primary-foreground rounded-2xl py-4 font-bold text-sm transition-all shadow-xl shadow-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                                    >
                                        <span className="flex items-center justify-center gap-2">
                                            <UploadCloud className="w-5 h-5" />
                                            {reviewCopy.uploadAgain}
                                        </span>
                                    </button>}
                                    <Link href="/wallet/add?method=manual" className={freeAttemptUsed ? "pw-primary-button" : "pw-soft-button"}>{t.wallet.manualEntry}</Link>

                                    <Link className="pw-soft-button" href="/wallet">{t.nav.wallet}</Link>
                                </div>
                            </div>
                        ) : reviewData?.status === 'action_needed' ? (
                            /* ── Analysis Failed State ── */
                            <div className="space-y-6">
                                <div role="status" className="flex flex-col items-center gap-4 py-4">
                                    <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                                        <AlertTriangle className="w-7 h-7 text-amber-500" />
                                    </div>
                                    <div className="text-center">
                                        <p className="text-sm font-semibold text-foreground">
                                            {blockedCopy.title}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {freeAttemptUsed ? reviewCopy.savedFree : blockedCopy.hint}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-3 pt-4">
                                    {!freeAttemptUsed && reviewData?.processingErrorCode !== "INITIAL_EXTRACTION_USED" && (
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                if (!createdPolicyId || retryingAnalysis) return
                                                setRetryingAnalysis(true)
                                                try {
                                                    const result = await retryPolicyAnalysis(createdPolicyId)
                                                    if ('error' in result) {
                                                        toast.error(mapWalletErrorToMessage(result.error, t, 'analysis'))
                                                        return
                                                    }
                                                    setReviewData(null)
                                                } catch {
                                                    toast.error(reviewCopy.checkFailed)
                                                } finally {
                                                    setRetryingAnalysis(false)
                                                }
                                            }}
                                            disabled={retryingAnalysis}
                                            className="w-full bg-primary hover:bg-primary-hover text-primary-foreground rounded-2xl py-4 font-bold text-sm transition-all shadow-xl shadow-primary/25 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                                        >
                                            <span className="flex items-center justify-center gap-2">
                                                <RefreshCw className={`w-5 h-5 ${retryingAnalysis ? 'animate-spin' : ''}`} />
                                                {reviewCopy.tryAgain}
                                            </span>
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => router.push(`/wallet/${createdPolicyId}/edit`)}
                                        className="w-full rounded-2xl py-3.5 font-bold text-sm text-foreground border border-border hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                    >
                                        <span className="flex items-center justify-center gap-2">
                                            <Pencil className="w-4 h-4" />
                                            {reviewCopy.edit}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => router.push(createdPolicyId ? `/wallet/${createdPolicyId}` : '/wallet')}
                                        className="text-xs text-muted-foreground hover:text-foreground underline transition-colors mt-2"
                                    >
                                        {reviewCopy.skipForNow}
                                    </button>
                                </div>
                            </div>
                        ) : !reviewData && pause ? (
                            <div className="space-y-4 text-center">
                                <p role="alert">{pause === "session" ? reviewCopy.checkSession : pause === "delay" ? reviewCopy.checkDelayed : reviewCopy.checkFailed}</p>
                                {pause === "session" ? (
                                    <Link className="pw-soft-button" href="/auth/signin?callbackUrl=%2Fwallet">{t.wallet.errors.sessionExpiredCta}</Link>
                                ) : (
                                    <div className="flex flex-col gap-3">
                                        <button className="pw-soft-button" type="button" onClick={() => {
                                            reviewHeading.current?.focus()
                                            setPause(null)
                                            void pollReviewData()
                                        }}>{reviewCopy.checkStatus}</button>
                                        <Link className="pw-soft-button" href="/wallet">{t.nav.wallet}</Link>
                                    </div>
                                )}
                            </div>
                        ) : !reviewData ? (
                            /* ── Skeleton / Loading State ── */
                            <div className="space-y-6">
                                <div role="status" className="flex flex-col items-center gap-4 py-4">
                                    <div className="relative">
                                        <div className="w-16 h-16 rounded-full bg-primary-soft flex items-center justify-center">
                                            <Sparkles className="w-7 h-7 text-primary dark:text-mint animate-pulse" />
                                        </div>
                                    </div>
                                    <div className="text-center">
                                        <p className="text-sm font-semibold text-foreground">
                                            {reviewCopy.analyzing}
                                        </p>
                                    </div>
                                </div>

                                {/* Spec v2 §10.2 step 3: a stepped reading state — not a blank
                                    spinner — and every step is a FACT. This screen exists only
                                    after createPolicy stored the document (step 1 done), and
                                    shows while the polled status is still «analyzing» (step 2
                                    active). The coverage and insights steps used to tick on a
                                    5/15/40-second clock whatever the server did (A5). */}
                                <ol className="space-y-2" aria-label={reviewCopy.analyzing}>
                                    {[reviewCopy.stepUploading, reviewCopy.stepExtracting].map((label, i) => {
                                        const done = i === 0
                                        return (
                                            <li key={label} className="flex items-center gap-3 text-sm" aria-current={done ? undefined : 'step'}>
                                                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? 'bg-primary text-primary-foreground' : 'bg-primary-soft text-primary dark:text-mint'}`} aria-hidden="true">
                                                    {done ? <Check className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                                </span>
                                                <span className="text-foreground">{label}</span>
                                            </li>
                                        )
                                    })}
                                </ol>

                                {/* Skeleton rows */}
                                <div className="space-y-4 pt-2">
                                    {[1, 2, 3, 4].map(i => (
                                        <div key={i} className="flex items-center gap-4">
                                            <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
                                            <div className="flex-1 space-y-2">
                                                <Skeleton className="h-3 w-24" />
                                                <Skeleton className="h-4 w-40" />
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div className="pt-4 text-center">
                                    <button
                                        type="button"
                                        onClick={() => router.push(createdPolicyId ? `/wallet/${createdPolicyId}` : '/wallet')}
                                        className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                                    >
                                        {reviewCopy.skipForNow}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* ── Spec v2 §10.2 steps 4–5: what was read, with a way
                                to correct it, then the two next things to do. The
                                policy is already in the wallet; a «save» button here
                                would pretend otherwise. The agent-only extraction
                                review (verification) is a different, professional step. ── */
                            <div className="space-y-6">
                                <div role="status" className="flex flex-col items-center gap-4 py-4">
                                    <div className="w-16 h-16 rounded-full bg-primary-soft flex items-center justify-center">
                                        <BadgeCheck className="w-7 h-7 text-primary dark:text-mint" />
                                    </div>
                                    <div className="text-center">
                                        <p className="text-sm font-semibold text-foreground">
                                            {reviewCopy.success}
                                        </p>
                                    </div>
                                </div>

                                <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                                    {([
                                        [reviewCopy.insurer, displayInsurerName(reviewData.insurerName)],
                                        [reviewCopy.policyType, (t.policyTypes as Record<string, string>)[reviewData.lineOfBusiness] ?? reviewData.lineOfBusiness],
                                        [t.wallet.policyNumber, displayPolicyNumber(reviewData.policyNumber)],
                                        [reviewCopy.period, reviewData.startDate && reviewData.endDate ? `${formatDate(reviewData.startDate, locale)} – ${formatDate(reviewData.endDate, locale)}` : null],
                                        // A17: an unread premium is stored as 0 — «Δεν βρέθηκε στο έγγραφο», never «0,00 €».
                                        [reviewCopy.premium, hasRecordedPremium(reviewData) ? formatCurrency(Number(reviewData.premiumAmount), locale, { currency: reviewData.premiumCurrency, decimals: 2 }) : null],
                                    ] as Array<[string, string | null | undefined]>).map(([label, value]) => (
                                        <div key={label} className="min-w-0">
                                            <dt className="text-caption text-muted-foreground">{label}</dt>
                                            <dd className={`font-semibold [overflow-wrap:anywhere] ${value ? 'text-foreground' : 'text-muted-foreground'}`}>{value || reviewCopy.notFound}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {deepAnalysisAvailable ? (
                                    <>
                                        <div className="flex flex-col gap-3 pt-2">
                                            <button
                                                type="button"
                                                onClick={analyseCoverage}
                                                disabled={analysing}
                                                className="pw-primary-button w-full"
                                            >
                                                {analysing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                                                {t.dashboard.runAnalysis}
                                            </button>
                                            {advisorAction}
                                            <button
                                                type="button"
                                                onClick={() => router.push(`/wallet/${createdPolicyId}`)}
                                                className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                                            >
                                                {reviewCopy.viewPolicy}
                                            </button>
                                        </div>

                                        <UpgradeModal
                                            isOpen={analysisUpgradeOpen}
                                            onClose={() => setAnalysisUpgradeOpen(false)}
                                            featureKey="full_ai_policy_analysis"
                                            triggerSource="wallet_add_policy_success"
                                            returnTo={`/wallet/${createdPolicyId}`}
                                        />
                                    </>
                                ) : (
                                    /* A5: on a plan without the deep check, the first action
                                       after the first upload is the policy that was just read
                                       — not a paywalled «Κατανόηση ασφαλιστηρίου» that wrote a
                                       blocked run per click and opened a checkout. Where the
                                       check lives is stated, not sold. */
                                    <div className="flex flex-col gap-3 pt-2" data-deep-analysis="not_in_plan">
                                        <p className="text-sm leading-relaxed text-muted-foreground">
                                            {reviewCopy.deepAnalysisNotInPlan.replace('{plan}', deepAnalysisPlan)}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => router.push(`/wallet/${createdPolicyId}`)}
                                            className="pw-primary-button w-full"
                                        >
                                            <FileText className="w-5 h-5" />
                                            {reviewCopy.viewPolicy}
                                        </button>
                                        {advisorAction}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={() => router.push(`/wallet/${createdPolicyId}/edit?returnTo=/wallet/${createdPolicyId}`)}
                                    className="pw-soft-button w-full"
                                >
                                    <Pencil className="w-4 h-4" />
                                    {reviewCopy.edit}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    // ────────────────────────────── UPLOAD FORM ──────────────────────────────
    return (
        <div className="pw-page-shell">
            {/* The page's own way back sits on the canvas; a second white bar under the
                app's header read as another app inside this one. */}
            <div className="mx-auto max-w-page-wide px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => router.push("/wallet")}
                        aria-label={t.common.back}
                        // min-h-11 min-w-11: p-2 around a w-5 icon is 36px wide, and
                        // the h-16 header stretched it to 36x44 — measured on
                        // /wallet/add at 320/390/430. Explicit, like MainNav's rows,
                        // so a padding change cannot silently sink it again.
                        className="grid min-h-11 min-w-11 place-items-center -ml-2 text-muted-foreground hover:text-foreground transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="text-sm font-semibold text-foreground">{t.nav.wallet}</span>
                </div>
            </div>

            <div className="mx-auto max-w-page-wide px-4 pb-10 pt-3 sm:px-6 lg:px-8 [&>form]:max-w-3xl">
                <AiConsentModal
                    isOpen={consentModalOpen}
                    onClose={() => {
                        setConsentModalOpen(false)
                        setConsentDeclined(true)
                        pendingFormDataRef.current = null
                    }}
                    onConsented={() => {
                        setAiConsent(true)
                        setConsentModalOpen(false)
                        const pending = pendingFormDataRef.current
                        pendingFormDataRef.current = null
                        if (pending) submitPolicy(pending)
                    }}
                    source="wallet_add_policy"
                />

                <UpgradeModal
                    isOpen={limitModalOpen}
                    onClose={() => setLimitModalOpen(false)}
                    featureKey="policy_upload_limit"
                    triggerSource="add_policy_limit"
                    returnTo="/wallet/add"
                />

                <form onSubmit={handleSubmit} className={fileChosen ? "space-y-4" : "space-y-8"}>

                    {manual ? (
                        <>
                            <h1 className="text-xl font-semibold">{planFull ? t.wallet.addPolicy : t.wallet.manualEntry}</h1>
                            {!planFull && initialExtraction === "unavailable" && (
                                <p role="status" className="text-sm leading-relaxed">{t.wallet.initialExtractionUnavailable}{" "}
                                    <button type="button" className="font-semibold text-primary underline" onClick={() => router.refresh()}>{t.wallet.retryAllowance}</button>
                                </p>
                            )}
                            {!planFull && initialExtraction === "used" && (
                                <p className="text-sm leading-relaxed">{t.wallet.initialExtractionUsed}{" "}
                                    <Link className="font-semibold text-primary underline" href="/upgrade">{t.wallet.comparePlansLink}</Link>
                                </p>
                            )}
                            <PolicyCapacityNotice capacity={capacity} />
                        </>
                    ) : (
                    <div className="pw-card pw-pad">


                        <div className="relative z-10">
                            <div className={`flex items-center gap-3 ${fileChosen ? "mb-3" : "mb-6"}`}>
                                <div className="w-10 h-10 shrink-0 bg-primary-soft rounded-xl flex items-center justify-center text-primary dark:text-mint">
                                    <UploadCloud className="w-5 h-5" />
                                </div>
                                {/* This is the page's primary heading in the state
                                    users actually land on — AddPolicyClient returns
                                    from several places and the sr-only headings added
                                    earlier both landed in a branch that never renders,
                                    so the route reported no <h1> at all. */}
                                <h1 className="text-xl font-semibold text-foreground">
                                    {t.wallet.uploadDocument}
                                </h1>
                            </div>

                            <p hidden={planFull || fileChosen} className="mb-5 text-sm leading-relaxed text-muted-foreground">{t.policyholderExperience.uploadLead}</p>
                            {/* The plan's room, before any file is chosen (B4). */}
                            <PolicyCapacityNotice
                                capacity={capacity}
                                className={planFull ? "mb-2" : fileChosen ? "hidden" : "-mt-3 mb-4"}
                            />
                            {!planFull && (
                            <>
                            <UploadDropzone
                                onFiles={(files) => {
                                    setGate(null)
                                    setSelectedFiles(prev => {
                                        const next = [...prev, ...files]
                                        if (next.length > MAX_ADD_POLICY_FILES) {
                                            setFieldErrors(e => ({ ...e, files: fill(formCopy.tooManyFiles, { max: String(MAX_ADD_POLICY_FILES) }) }))
                                            return next.slice(0, MAX_ADD_POLICY_FILES)
                                        }
                                        setFieldErrors(e => ({ ...e, files: undefined }))
                                        return next
                                    })
                                }}
                                accept={acceptAttribute("policy")}
                                inputId="file-upload"
                                inputName="files"
                                compact={fileChosen}
                                title={fileChosen ? formCopy.addAnotherFile : t.wallet.tapToUpload}
                                hint={t.wallet.dragDrop}
                            />

                            {/* Spec v2 §18.1 / §23.1: a photo of the paper policy through the
                                standard file input's `capture` — the same gate reads scans. */}
                            <label className={fileChosen ? "hidden" : "pw-soft-button mt-3 w-full cursor-pointer sm:w-auto"}>
                                <Camera className="h-4 w-4" aria-hidden="true" />
                                {formCopy.takePhoto}
                                <input
                                    type="file"
                                    accept={acceptAttribute("image")}
                                    capture="environment"
                                    className="sr-only"
                                    onChange={(e) => {
                                        const files = Array.from(e.target.files ?? [])
                                        e.target.value = ''
                                        if (files.length === 0) return
                                        setGate(null)
                                        setSelectedFiles((prev) => [...prev, ...files].slice(0, MAX_ADD_POLICY_FILES))
                                        setFieldErrors((prev) => ({ ...prev, files: undefined }))
                                    }}
                                />
                            </label>
                            </>
                            )}

                            {gate && gateCopy && (
                                <div id="add-policy-gate" role="alert" data-gate-code={gate.code} className="mt-4 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-900/10 p-4">
                                    <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                                        <span>{gateCopy.title}</span>
                                    </p>
                                    <p className="mt-1 text-sm text-muted-foreground">{gateCopy.detail}</p>
                                    <p className="mt-1 text-sm text-foreground">{gateCopy.action}</p>
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {gate.detectedBranch && gate.detectedBranch !== gate.declaredBranch && (
                                            <button type="button" onClick={() => resubmitAs(gate.detectedBranch!)} disabled={isPending} className="pw-primary-button">
                                                {fill(formCopy.gateChangeType, { branch: branchLabel(gate.detectedBranch) })}
                                            </button>
                                        )}
                                        {gate.status === 'requires_review' && gate.resolvable && (
                                            <button type="button" onClick={resubmitConfirmed} disabled={isPending} className="pw-soft-button">
                                                {gate.declaredBranch
                                                    ? fill(formCopy.gateContinueAs, { branch: branchLabel(gate.declaredBranch) })
                                                    : formCopy.gateConfirm}
                                            </button>
                                        )}
                                        <button type="button" onClick={() => { setGate(null); setSelectedFiles([]) }} className="pw-soft-button">
                                            {formCopy.gateUploadAnother}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {fieldErrors.files && (
                                <p id="add-policy-files-error" role="alert" className="mt-2 ml-1 text-xs font-semibold text-red-700 dark:text-red-400">
                                    {fieldErrors.files}
                                </p>
                            )}

                            {selectedFiles.length > 0 && (
                                <div className="mt-4 space-y-2">
                                    {selectedFiles.map((file, idx) => (
                                        <div key={idx} className="flex items-center justify-between p-3 bg-muted rounded-xl border border-border animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center gap-3 overflow-hidden">
                                                <div className="w-8 h-8 bg-red-100 dark:bg-red-900/20 text-red-700 dark:text-rose-200 rounded-lg flex items-center justify-center flex-shrink-0">
                                                    <FileText className="w-4 h-4" />
                                                </div>
                                                <div className="truncate">
                                                    <p className="text-sm font-bold text-foreground truncate">{file.name}</p>
                                                    <p className="text-xs text-muted-foreground">{formatFileSize(file.size, language)}</p>
                                                </div>
                                            </div>
                                            <button type="button" onClick={() => removeFile(idx)} aria-label={t.common.delete} className="grid min-h-11 min-w-11 shrink-0 place-items-center text-muted-foreground hover:text-red-500 transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40">
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div hidden={planFull} className="mt-4 flex items-center gap-2 p-3 bg-primary-tint dark:bg-primary/10 rounded-xl border border-primary-soft dark:border-primary/20">
                                <Shield className="w-4 h-4 shrink-0 text-primary dark:text-mint" aria-hidden="true" />
                                <p className="text-xs font-semibold text-primary dark:text-mint">
                                    {initialExtraction === "available" ? t.wallet.initialExtraction : t.wallet.aiExtraction}
                                </p>
                            </div>
                        </div>
                    </div>

                    )}
                    {!planFull && <>
                    {!uploadBlocked && !fileChosen && <Link className="pw-soft-button" href={manual ? "/wallet/add" : "/wallet/add?method=manual"}>
                        {manual ? t.wallet.uploadDocument : t.wallet.manualEntry}
                    </Link>}
                    <div className="space-y-2">
                        <label htmlFor="add-lineOfBusiness" className="block text-sm font-semibold">{t.wallet.coverageType}</label>
                        <select required={manual} id="add-lineOfBusiness" name="lineOfBusiness" value={selectedBranch}
                            onChange={(event) => setSelectedBranch(event.target.value)} className="pw-input" aria-describedby="category-hint">
                            <option value="">{manual ? t.wallet.selectTypePlaceholder : t.policyholderExperience.automaticType}</option>
                            {types.map((item) => <option key={item.id} value={item.slug}>{t.policyTypes[item.slug as keyof typeof t.policyTypes] || item.name}</option>)}
                        </select>
                        <p hidden={manual || fileChosen} id="category-hint" className="text-sm text-muted-foreground">{t.policyholderExperience.typeHint}</p>
                    </div>

                    <details open={manual || undefined} className="pw-card pw-pad">
                        <summary className="cursor-pointer min-h-11 py-2 text-sm font-semibold">{manual ? t.wallet.policyDetails : t.policyholderExperience.optionalDetails}</summary>
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-muted rounded-xl flex items-center justify-center text-muted-foreground">
                                <FileText className="w-5 h-5" />
                            </div>
                            <h2 className="text-xl font-black text-foreground">
                                {t.wallet.policyDetails}
                            </h2>
                        </div>

                        <div className="space-y-6">
                            <div className="grid grid-cols-1 gap-6">
                                {/* Insurer - OPTIONAL */}
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center ml-1">
                                        <label htmlFor="add-insurerName" className="text-xs font-bold text-muted-foreground">
                                            {t.wallet.insurerProvider}
                                        </label>
                                        <span hidden={manual} className="text-kicker font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{t.wallet.optional}</span>
                                    </div>
                                    <div className="relative">
                                        <select
                                            required={manual} id="add-insurerName"
                                            name="insurerName"
                                            className="pw-input appearance-none"
                                        >
                                            <option value="">{manual ? t.wallet.selectProvider : t.wallet.selectOrEmpty}</option>
                                            {insurers.map(i => (
                                                <option key={i.id} value={i.name}>{i.name}</option>
                                            ))}
                                        </select>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
                                            <Shield className="w-4 h-4 text-muted-foreground" />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Policy Number - OPTIONAL */}
                            <div className="space-y-2">
                                <div className="flex justify-between items-center ml-1">
                                    <label htmlFor="add-policyNumber" className="text-xs font-bold text-muted-foreground">
                                        {t.wallet.policyNumber}
                                    </label>
                                    <span hidden={manual} className="text-kicker font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{t.wallet.optional}</span>
                                </div>
                                <div className="relative">
                                    <Hash className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                    <input
                                        required={manual} id="add-policyNumber"
                                        type="text"
                                        name="policyNumber"
                                        placeholder={formCopy.policyNumberPlaceholder}
                                        className="pw-input pl-10 pr-4 pointer-events-auto"
                                    />
                                </div>
                            </div>

                            {manual && (
                                <label className="block text-sm font-semibold">
                                    {t.policyholderExperience.termPremium} (€) · {t.wallet.optional}
                                    <input type="number" min="0" step="0.01" name="premiumAmount" className="pw-input mt-2" />
                                </label>
                            )}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label htmlFor="add-startDate" className="text-xs font-bold text-muted-foreground ml-1 block">{t.wallet.startDate}</label>
                                    <input
                                        onChange={event => setStartDate(event.target.value)} required={manual} id="add-startDate"
                                        type="date"
                                        name="startDate"
                                        className="pw-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label htmlFor="add-endDate" className="text-xs font-bold text-muted-foreground ml-1 block">{t.wallet.endDate}</label>
                                    <input
                                        min={manual && startDate && Number.isFinite(Date.parse(startDate)) ? new Date(Date.parse(startDate) + 86400000).toISOString().slice(0, 10) : undefined}
                                        required={manual} id="add-endDate"
                                        type="date"
                                        name="endDate"
                                        className="pw-input"
                                    />
                                </div>
                            </div>
                        </div>
                    </details>

                    </>}
                    {consentDeclined && !aiConsent && !manual && <ConsentDeclinedNotice />}
                    {/* Submit Button */}
                    <button
                        type="submit"
                        hidden={planFull} disabled={isPending || planFull}
                        className="pw-primary-button w-full"
                    >
                        <span className="relative z-10 flex items-center justify-center gap-2">
                            {isPending ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    {t.wallet.processing}
                                </>
                            ) : (
                                <>
                                    {t.wallet.addToWalletAction}
                                    <Check className="w-5 h-5" />
                                </>
                            )}
                        </span>
                    </button>

                    <p className="text-center text-xs text-muted-foreground">
                        {t.wallet.securityNote}
                    </p>
                </form>
            </div>
        </div>
    )
}
