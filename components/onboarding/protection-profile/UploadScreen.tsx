"use client"

import { forwardRef, useRef, useState } from "react"
import Link from "next/link"
import { AlertTriangle, FileText, Loader2, Upload } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { UploadDropzone } from "@/components/ui/UploadDropzone"
import { AiConsentModal } from "@/components/ui/AiConsentModal"
import { acceptAttribute } from "@/lib/security/file-upload"
import { getOnboardingAnalysisStatus, triggerOnboardingAnalysis, uploadOnboardingPolicy } from "@/app/onboarding/actions"
import type { TranslationKeys } from "@/lib/i18n/translations/el"
import { PolicyCapacityNotice } from "@/components/wallet/PolicyCapacityNotice"
import { capacityState, type PolicyCapacity } from "@/lib/wallet/policy-capacity"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { ANALYSIS_POLL_TIMEOUT_MS, usePolling } from "@/hooks/usePolling"
import type { OnboardingAnalysisStatus } from "@/lib/onboarding/analysis-outcome"

export type UploadLabels = TranslationKeys["onboarding"]["protectionProfile"]["upload"]
export type UploadPhase = "idle" | "uploading" | "reading" | "queued" | "completed" | "needs_review" | "failed" | "rejected" | "limit" | "signed_out"

/**
 * Where «Σύνδεση» goes when the session ended mid-upload (journeys audit B11):
 * sign-in, then straight back to this flow — the callback is a fixed internal
 * path, never one read from the page.
 */
export const ONBOARDING_SIGN_IN_HREF = `/auth/signin?callbackUrl=${encodeURIComponent("/onboarding")}`

/** The code the onboarding actions answer with when the session has ended. */
const UNAUTHORIZED = "UNAUTHORIZED"
const isSignedOut = (result: unknown): boolean =>
    typeof result === "object" && result !== null && (result as { error?: unknown }).error === UNAUTHORIZED

/**
 * The document gate's verdict on the chosen file, as the upload action returns
 * it (lib/ingestion/document-gate.ts). Nothing was stored and nothing was
 * analysed: the CODE picks the copy, `resolvable` decides whether the person
 * may confirm and continue with the same file.
 */
export type UploadGateVerdict = {
    status: "rejected" | "requires_review"
    code: string
    documentKind: string
    detectedBranch: string | null
    resolvable: boolean
}
/**
 * What the reading came to, as the flow receives it. `needs_review`: the
 * document was read and carries no policy — kept in the wallet, credited
 * with nothing on the map.
 */
export type UploadOutcome = "completed" | "queued" | "needs_review"

/**
 * Keep-and-inform codes the reading can stop on: the document is kept and the
 * person is told WHY, in their language, never the generic «failed». The caps
 * live in lib/ai-spend; the codes are policy-discard's dispositions.
 */
const KEEP_AND_INFORM_CODES = new Set(["AI_DAILY_LIMIT", "TOKEN_LIMIT_BLOCKED", "AI_UNAVAILABLE", "AI_CONSENT_REQUIRED"])

/**
 * The reframed first upload: not «upload a policy» but «now let's see what
 * you already have» — the comparison against the map the person just saw.
 * A slim in-flow uploader on the existing onboarding actions and the
 * existing AI-consent gate; the status it reports is the real one, and it
 * never says «ready» unless the reading completed — and never «Το διαβάσαμε»
 * over a document that turned out not to be a policy.
 */
export const UploadScreen = forwardRef<HTMLHeadingElement, {
    labels: UploadLabels
    startingFrom: string[]
    hasAiConsent: boolean
    /**
     * False when the server-resolved plan does not include the deep reading:
     * the hint then says presence is what this upload establishes, not the
     * limits. Decided by the server state, never guessed on the client.
     */
    deepAnalysisAvailable: boolean
    /**
     * The plan's room (`canUserAddPolicy`, resolved on the server). At the
     * limit the dropzone is withheld and the screen says so BEFORE a file is
     * chosen; it used to show a generic upload failure afterwards (journeys
     * audit B4). Absent = not known.
     */
    initialExtraction?: import("@/lib/ai-spend/initial-extraction").InitialExtraction
    policyCapacity?: PolicyCapacity | null
    onUploaded: (policyId: string, outcome: UploadOutcome) => void
    onLater: () => void
    onPhase?: (phase: UploadPhase, errorCode?: string) => void
    busy: boolean
}>(function UploadScreen({ labels, startingFrom, hasAiConsent, deepAnalysisAvailable, initialExtraction, policyCapacity = null, onUploaded, onLater, onPhase, busy }, headingRef) {
    const { t } = useLanguage()
    const [recovery, setRecovery] = useState<"saved" | "discarded" | "unknown" | null>(null)
    const manualOnly = initialExtraction === "used" || initialExtraction === "unavailable"
    const [file, setFile] = useState<File | null>(null)
    const [phase, setPhase] = useState<UploadPhase>("idle")
    const [gate, setGate] = useState<UploadGateVerdict | null>(null)
    const [aiConsent, setAiConsent] = useState(hasAiConsent)
    const [consentOpen, setConsentOpen] = useState(false)
    const [policyId, setPolicyId] = useState<string | null>(null)
    const [stopCode, setStopCode] = useState<string | null>(null)
    const pendingRef = useRef<File | null>(null)
    const [capacity, setCapacity] = useState<PolicyCapacity | null>(policyCapacity)
    const planFull = capacityState(capacity)?.kind === "full"
    // The deep reading runs off the request (B13): the action enqueues it and
    // hands back the run, and this screen watches it on the shared schedule.
    const [watching, setWatching] = useState<{ policyId: string; runId: string } | null>(null)

    const move = (next: UploadPhase, errorCode?: string) => {
        setPhase(next)
        onPhase?.(next, errorCode)
    }

    /** A terminal answer about the reading, from the start action or the poll. */
    const settle = (analysis: { status: OnboardingAnalysisStatus; error?: string }) => {
        const code = analysis.status === "failed" ? analysis.error ?? null : null
        setStopCode(code && KEEP_AND_INFORM_CODES.has(code) ? code : null)
        if (analysis.status === "needs_review") {
            // The chosen file is spent: the CTA waits for another one.
            setFile(null)
            move("needs_review", "extraction_empty")
            return
        }
        move(analysis.status === "completed" ? "completed" : analysis.status === "failed" ? "failed" : "queued", analysis.status === "failed" ? "analysis_failed" : undefined)
    }

    usePolling(
        async () => {
            if (!watching) return
            const result = await getOnboardingAnalysisStatus(watching.policyId, watching.runId).catch(() => null)
            // A failed poll is not an answer: the next tick asks again.
            if (!result) return
            if (isSignedOut(result)) {
                setWatching(null)
                move("signed_out")
                return
            }
            if (result.status === "running") return
            setWatching(null)
            settle(result)
        },
        {
            enabled: watching !== null,
            timeoutMs: ANALYSIS_POLL_TIMEOUT_MS,
            // Five minutes is the spec's honest limit: the reading continues
            // server-side and the person is told it will finish later — the
            // `policy_analyzed` notification closes the loop.
            onTimeout: () => {
                setWatching(null)
                move("queued")
            },
        }
    )

    const submit = async (chosen: File, confirmed = false) => {
        // A retry after a failed READING must not upload the same document
        // again: the policy already exists, and a second tap produced a second
        // «AI Analyzing…» row in the wallet. Re-run the reading on the row we have.
        //
        // After «needs_review» the opposite holds: the row we have holds a
        // document that is not a policy, so the next file is a NEW upload —
        // re-reading the empty one would only find nothing again. After a gate
        // verdict nothing was stored at all, so there is no row to reuse.
        let id = phase === "needs_review" || phase === "rejected" ? null : policyId
        if (!id) {
            move("uploading")
            try {
                const formData = new FormData()
                formData.append("file", chosen)
                // The person read the hold («needs a confirmation») and confirmed.
                if (confirmed) formData.append("branchConfirmed", "true")
                const result = await uploadOnboardingPolicy(formData)
                // The session ended (B11): say so and keep the chosen file —
                // never the generic «failed», and never a redirect that drops it.
                if (isSignedOut(result)) {
                    move("signed_out")
                    return
                }
                // The plan is full: the action refused before reading the
                // file. Say so where the dropzone was — not «upload failed».
                if (!result.success && "code" in result && result.code === "POLICY_LIMIT_REACHED") {
                    const refused = "capacity" in result ? (result.capacity as PolicyCapacity | undefined) : undefined
                    setCapacity(refused ?? (capacity?.limit != null ? { used: capacity.limit, limit: capacity.limit } : null))
                    setFile(null)
                    move("limit", "policy_limit_reached")
                    return
                }
                if (!result.success || !result.policyId) {
                    // The document gate refused or held the file BEFORE anything
                    // was stored or analysed. Say what it was; keep the file only
                    // when confirming can resolve it.
                    const verdict = "gate" in result ? (result.gate as UploadGateVerdict | undefined) : undefined
                    if (verdict) {
                        setGate(verdict)
                        if (!verdict.resolvable) setFile(null)
                        move("rejected", verdict.code)
                        return
                    }
                    move("failed", "upload_failed")
                    return
                }
                setGate(null)
                id = result.policyId
                setPolicyId(id)
            } catch {
                move("failed", "upload_failed")
                return
            }
        }
        try {
            move("reading")
            const analysis: { status: OnboardingAnalysisStatus; error?: string; runId?: string } =
                await triggerOnboardingAnalysis(id)
            if (isSignedOut(analysis)) {
                // The row exists; a tap after signing in re-reads it, never
                // uploads the same document twice.
                move("signed_out")
                return
            }
            // Enqueued: watch the run, still «Το διαβάζουμε…». Without a run
            // to watch (the basic reading already in flight) the screen says
            // it will finish later, as before.
            if (analysis.status === "running" && analysis.runId) {
                setWatching({ policyId: id, runId: analysis.runId })
                return
            }
            // The one-time claim can be spent even if the provider failed.
            // Check whether there is a record to edit before offering another upload.
            if (initialExtraction === "available" && (analysis.status === "failed" || analysis.status === "needs_review")) {
                const { getPolicyAnalysisStatus } = await import("@/app/(protected)/wallet/actions")
                const probe = await getPolicyAnalysisStatus(id)
                if ("error" in probe && probe.error !== "Not found") {
                    move("signed_out")
                    return
                }
                if (probe.initialClaimed || analysis.error === "INITIAL_EXTRACTION_USED") {
                    setRecovery("error" in probe ? "discarded" : "saved")
                } else if ("error" in probe) {
                    setPolicyId(null)
                }
            }
            settle(analysis)
        } catch {
            // No acknowledgement of a queued run. Never promise completion.
            setRecovery("unknown")
            move("failed", "status_unknown")
        }
    }

    const start = () => {
        if (!file) return
        if (!aiConsent) {
            pendingRef.current = file
            setConsentOpen(true)
            return
        }
        void submit(file)
    }

    const statusText: Partial<Record<UploadPhase, string>> = {
        uploading: labels.status.uploading,
        reading: labels.status.reading,
        queued: labels.status.queued,
        completed: labels.status.completed,
        needs_review: labels.status.needsReview,
        failed: phase === "failed" && !policyId
            ? labels.uploadFailed
            : stopCode
              ? mapWalletErrorToMessage(stopCode, t, "analysis")
              : labels.status.failed,
    }
    const inFlight = phase === "uploading" || phase === "reading"
    const done = phase === "queued" || phase === "completed"
    const canChoose = !done && !planFull && !manualOnly && !recovery
    const needsReview = phase === "needs_review"
    const rejected = phase === "rejected" && gate !== null
    const signedOut = phase === "signed_out"

    // The gate's copy is the ONE block every upload surface shares
    // (wallet.batchUpload.failures); the kind label fills `{kind}`.
    const gateCopy = (() => {
        if (!gate) return null
        const failures = t.wallet.batchUpload.failures as Record<string, { title: string; detail: string; action: string }>
        const entry = failures[gate.code] ?? failures.UNKNOWN_ERROR
        const kinds = t.wallet.batchUpload.documentKinds as Record<string, string>
        const kind = kinds[gate.documentKind] ?? kinds.other
        const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_m, key: string) => (key === "kind" ? kind : ""))
        return { title: entry.title, detail: fill(entry.detail), action: fill(entry.action) }
    })()

    return (
        <section aria-labelledby="protection-upload-heading">
            <AiConsentModal
                isOpen={consentOpen}
                onClose={() => setConsentOpen(false)}
                onConsented={() => {
                    setAiConsent(true)
                    setConsentOpen(false)
                    const pending = pendingRef.current
                    pendingRef.current = null
                    if (pending) void submit(pending)
                }}
                source="onboarding_upload"
            />
            <h1 id="protection-upload-heading" ref={headingRef} tabIndex={-1} className="text-h3 font-semibold tracking-tight text-foreground outline-none">
                {labels.title}
            </h1>
            {canChoose && <p className="mt-2 text-body leading-relaxed text-foreground">{labels.body}</p>}
            {canChoose && startingFrom.length > 0 ? (
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
                    <span>{labels.startingFrom}:</span>
                    {startingFrom.map((d) => (
                        <span key={d} className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
                            {d}
                        </span>
                    ))}
                </p>
            ) : null}
            {/* The hint («Όποιο έχεις πρόχειρο…») is the dropzone's own line —
                rendered ONCE, inside it. A second copy above the box read as
                the same sentence twice on the screen. */}
            {canChoose && !deepAnalysisAvailable ? (
                <p className="mt-3 text-caption leading-relaxed text-muted-foreground" data-tier-hint="limits_need_full_analysis">
                    {labels.limitsNeedFullAnalysis}
                </p>
            ) : null}

            <div className="mt-5">
                {/* The outcome line comes BEFORE the dropzone after a review
                    verdict, so the person reads why before choosing again. */}
                {needsReview && !recovery ? (
                    <p role="status" aria-live="polite" data-upload-outcome="needs_review" className="pw-subcard mb-3 p-3 text-sm leading-relaxed text-foreground">
                        {statusText.needs_review}
                    </p>
                ) : null}
                {signedOut ? (
                    // B11: the session ended. Named as that, with the way
                    // back to this flow; the chosen file stays chosen. On the
                    // card surface, not a sunken subcard: the sign-in door is a
                    // soft button, and on the sunken tint it read as plain text.
                    <div role="alert" data-upload-outcome="signed_out" className="pw-card mb-3 p-3 text-sm leading-relaxed text-foreground">
                        <p className="flex items-start gap-2 font-semibold">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                            <span>{labels.sessionExpired}</span>
                        </p>
                        <Link href={ONBOARDING_SIGN_IN_HREF} className="pw-soft-button mt-3 w-full sm:w-auto">
                            {labels.signIn}
                        </Link>
                    </div>
                ) : null}
                {rejected && gateCopy ? (
                    <div role="alert" data-upload-outcome="rejected" data-gate-code={gate.code} className="pw-subcard mb-3 p-3 text-sm leading-relaxed text-foreground">
                        <p className="flex items-start gap-2 font-semibold">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                            <span>{gateCopy.title}</span>
                        </p>
                        <p className="mt-1 text-muted-foreground">{gateCopy.detail}</p>
                        <p className="mt-1">{gateCopy.action}</p>
                        {gate.resolvable && file ? (
                            <button type="button" onClick={() => void submit(file, true)} disabled={inFlight || busy} className="pw-soft-button mt-3 w-full sm:w-auto">
                                {labels.gateConfirm}
                            </button>
                        ) : null}
                    </div>
                ) : null}
                {/* The plan's room, before a file is chosen (B4). Full = no dropzone. */}
                {done || policyId ? null : <PolicyCapacityNotice capacity={capacity} className="mb-3" />}
                {!done && !planFull && (recovery || manualOnly || (initialExtraction && phase === "idle")) && (
                    <p role="status" className="pw-subcard mb-3 p-3 text-sm leading-relaxed">
                        {recovery === "unknown" ? t.wallet.review.checkFailed
                            : recovery === "discarded" ? t.wallet.review.discardedFree
                            : recovery === "saved" ? t.wallet.review.savedFree
                            : initialExtraction === "used" ? t.wallet.initialExtractionUsed
                            : initialExtraction === "unavailable" ? t.wallet.initialExtractionUnavailable
                            : t.wallet.initialExtraction}
                    </p>
                )}
                {!canChoose ? null : (
                    <UploadDropzone
                        disabled={inFlight || busy}
                        onFiles={(files) => {
                            if (!files[0]) return
                            // A replacement file must never retry the previous policy.
                            setFile(files[0])
                            setPolicyId(null)
                            setGate(null)
                            setStopCode(null)
                            setPhase("idle")
                        }}
                        accept={acceptAttribute("policy")}
                        multiple={false}
                        inputId="protection-upload-file"
                        title={labels.choose}
                        hint={labels.hint}
                    />
                )}
                {canChoose && initialExtraction === "available" && !inFlight && !policyId && (
                    <Link href="/wallet/add?method=manual" className="pw-soft-button mt-3 w-full">{t.wallet.manualEntry}</Link>
                )}
                {file && !done && !recovery ? (
                    <p className="pw-subcard mt-3 flex items-center gap-2 p-3 text-sm text-foreground">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only">{labels.chosen}: </span>
                        <span className="min-w-0 truncate">{file.name}</span>
                    </p>
                ) : null}
                {!recovery && phase !== "rejected" && phase !== "idle" && phase !== "limit" && !needsReview && !signedOut ? (
                    <p role="status" aria-live="polite" className="mt-3 flex items-start gap-2 text-sm text-foreground">
                        {inFlight ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" /> : null}
                        <span>{statusText[phase]}</span>
                    </p>
                ) : null}
            </div>

            <div className="-mx-4 mt-6 flex flex-col gap-2 border-t border-border bg-background/95 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+var(--pw-bottom-obstruction,0px))] pt-3 backdrop-blur sm:mx-0 sm:flex-row sm:items-center sm:border-0 sm:bg-transparent sm:p-0 sm:pt-6">
                {planFull && !done ? null : recovery === "unknown" ? (
                    <Link href="/wallet" className="pw-primary-button">{t.nav.wallet}</Link>
                ) : recovery === "saved" && policyId ? (
                    <Link href={`/wallet/${policyId}/edit`} className="pw-primary-button">{t.wallet.review.edit}</Link>
                ) : manualOnly || recovery === "discarded" ? (
                    <Link href="/wallet/add?method=manual" className="pw-primary-button">{t.wallet.manualEntry}</Link>
                ) : done ? (
                    <button type="button" onClick={() => policyId && onUploaded(policyId, phase === "completed" ? "completed" : "queued")} disabled={busy} className="pw-primary-button w-full sm:w-auto">
                        {labels.seePicture}
                    </button>
                ) : (
                    <button type="button" onClick={start} disabled={!file || inFlight || busy || planFull} aria-busy={inFlight} className="pw-primary-button w-full sm:w-auto">
                        {inFlight ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                        {labels.cta}
                    </button>
                )}
                {needsReview ? (
                    // The picture is still there to see — with the honest strip,
                    // never credited with a document that carries no policy.
                    <button type="button" onClick={() => policyId && onUploaded(policyId, "needs_review")} disabled={busy} className="pw-soft-button w-full sm:w-auto">
                        {labels.seePicture}
                    </button>
                ) : null}
                {!done ? (
                    <button type="button" onClick={onLater} disabled={inFlight || busy} className="pw-soft-button w-full sm:w-auto">
                        {labels.later}
                    </button>
                ) : null}
            </div>
        </section>
    )
})
