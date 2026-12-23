"use client"

import { useState } from "react"
import * as Sentry from "@sentry/nextjs"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { useDialog } from "@/hooks/useDialog"
import { X } from "lucide-react"
import { athensDate } from "@/lib/wellness/nudges"
import { MedicScorecard } from "@/components/agent/MedicScorecard"
import {
    logOpportunityNote,
    suggestQualificationFromNotes,
    applyQualificationSuggestions,
    patchOpportunityMedic,
} from "@/app/(protected)/agent/actions"
import type { MedicData } from "@/lib/medic/types"
import type { MedicPatch } from "@/lib/medic/patch"
import type { QualificationSuggestions } from "@/lib/medic/suggest"

interface OpportunityUpdateModalProps {
    isOpen: boolean
    onClose: () => void
    opportunity: {
        id: string
        customerName: string
        title: string
        status: string
        notes?: string
        nextActionAt?: Date | string | null
        outcome?: string | null
        /** MEDIC qualification snapshot (read view — blueprint §F). */
        medic?: MedicData | null
    }
    onUpdate: (
        opportunityId: string,
        status: string,
        notes: string,
        nextActionDate?: string,
        outcome?: string
    ) => Promise<void>
    /** Reports persisted medic changes (patch / apply-suggestions) so the list
     *  row doesn't go stale — the modal re-seeds from the row on every open. */
    onMedicChange?: (opportunityId: string, medic: MedicData, medicScore: number) => void
}

export function OpportunityUpdateModal({ isOpen, onClose, opportunity, onUpdate, onMedicChange }: OpportunityUpdateModalProps) {
    const { t } = useLanguage()
    const dialogRef = useDialog<HTMLDivElement>(onClose, isOpen)
    const tt = t.agentModals.opportunityUpdate
    const OPPORTUNITY_STATUSES = [
        { value: 'open', label: tt.statusOpen, color: 'bg-status-warning-tint text-status-warning border-2 border-status-warning' },
        { value: 'contacted', label: tt.statusContacted, color: 'bg-status-info-tint text-status-info border-2 border-status-info' },
        { value: 'quoted', label: tt.statusQuoted, color: 'bg-primary-soft text-primary dark:text-mint border-2 border-primary' },
        { value: 'won', label: tt.statusWon, color: 'bg-status-success-tint text-status-success border-2 border-status-success' },
        { value: 'lost', label: tt.statusLost, color: 'bg-status-danger-tint text-status-danger border-2 border-status-danger' },
        { value: 'on_hold', label: tt.statusOnHold, color: 'bg-muted text-foreground border-2 border-border' },
    ]

    // Close reasons, scoped to the stage they belong to — these mirror
    // OPPORTUNITY_WON_OUTCOMES / OPPORTUNITY_LOST_OUTCOMES in types/enums.ts, and
    // the server drops any reason that does not match the target stage.
    const OUTCOMES: Record<string, { value: string; label: string }[]> = {
        won: [
            { value: 'new_business', label: tt.outcomeWonNewBusiness },
            { value: 'cross_sell', label: tt.outcomeWonCrossSell },
            { value: 'renewal', label: tt.outcomeWonRenewal },
            { value: 'proposal_accepted', label: tt.outcomeWonProposalAccepted },
        ],
        lost: [
            { value: 'too_expensive', label: tt.outcomeLostTooExpensive },
            { value: 'not_needed', label: tt.outcomeLostNotNeeded },
            { value: 'prefer_different', label: tt.outcomeLostPreferDifferent },
            { value: 'competitor', label: tt.outcomeLostCompetitor },
            { value: 'unresponsive', label: tt.outcomeLostUnresponsive },
            { value: 'other', label: tt.outcomeLostOther },
        ],
    }

    const [status, setStatus] = useState(opportunity.status)
    const [notes, setNotes] = useState(opportunity.notes || '')
    const [nextActionDate, setNextActionDate] = useState(
        opportunity.nextActionAt ? athensDate(new Date(opportunity.nextActionAt)) : ''
    )
    const [outcome, setOutcome] = useState(opportunity.outcome ?? '')
    const [isSubmitting, setIsSubmitting] = useState(false)
    // Discovery-note capture (MEDIC note create-path) — separate from the
    // status form so a note never rides along with an accidental status change.
    const [noteDraft, setNoteDraft] = useState('')
    const [savingNote, setSavingNote] = useState(false)

    const handleLogNote = async () => {
        if (!noteDraft.trim()) return
        setSavingNote(true)
        const res = await logOpportunityNote(opportunity.id, noteDraft).catch(() => null)
        setSavingNote(false)
        if (res && 'success' in res && res.success) {
            setNoteDraft('')
            toast.success(tt.logNoteSaved)
        } else {
            toast.error(tt.logNoteError)
        }
    }

    // suggestQualification (§I): AI proposes, the advisor confirms each row.
    const [suggesting, setSuggesting] = useState(false)
    const [suggestions, setSuggestions] = useState<QualificationSuggestions | null>(null)
    const [rejected, setRejected] = useState<Set<string>>(new Set())
    const [applying, setApplying] = useState(false)
    const [medicView, setMedicView] = useState<MedicData | null>(opportunity.medic ?? null)

    const handleSuggest = async () => {
        setSuggesting(true)
        setSuggestions(null)
        const res = await suggestQualificationFromNotes(opportunity.id).catch(() => null)
        setSuggesting(false)
        if (res && 'success' in res && res.success) {
            const s = res.suggestions
            if (s.stakeholders.length === 0 && s.criteria.length === 0 && !s.pain) {
                toast.info(tt.suggestNone)
            } else {
                setSuggestions(s)
                setRejected(new Set())
            }
        } else if (res && 'error' in res && res.error === 'NO_NOTES') {
            toast.info(tt.suggestNoNotes)
        } else if (res && 'error' in res && res.error === 'RATE_LIMITED') {
            toast.info(tt.suggestRateLimited)
        } else if (res && 'error' in res && res.error === 'TOKEN_LIMIT_BLOCKED') {
            toast.info(tt.suggestBudgetBlocked)
        } else {
            toast.error(tt.suggestError)
        }
    }

    const handleApplySuggestions = async () => {
        if (!suggestions) return
        const accepted: QualificationSuggestions = {
            stakeholders: suggestions.stakeholders.filter((_, i) => !rejected.has(`s${i}`)),
            criteria: suggestions.criteria.filter((_, i) => !rejected.has(`c${i}`)),
            pain: suggestions.pain && !rejected.has('pain') ? suggestions.pain : null,
        }
        setApplying(true)
        const res = await applyQualificationSuggestions(opportunity.id, accepted).catch(() => null)
        setApplying(false)
        if (res && 'success' in res && res.success) {
            setSuggestions(null)
            setMedicView(res.medic as MedicData)
            onMedicChange?.(opportunity.id, res.medic as MedicData, res.medicScore)
            toast.success(tt.suggestApplied)
        } else {
            toast.error(tt.suggestError)
        }
    }

    // §F inline fields: € value-at-risk + stakeholder identification.
    const handleMedicPatch = async (patch: MedicPatch) => {
        // A transport failure REJECTS rather than returning. MedicScorecard
        // wraps this in try/finally with no catch, and its callers invoke it as
        // `void submit(...)` — so the rejection escaped as an unhandled promise
        // rejection and the advisor was told nothing: the value-at-risk or
        // stakeholder edit simply did not save, silently.
        try {
            const res = await patchOpportunityMedic(opportunity.id, patch)
            if (res && 'success' in res && res.success) {
                setMedicView(res.medic as MedicData)
                onMedicChange?.(opportunity.id, res.medic as MedicData, res.medicScore)
                return
            }
            toast.error(tt.scPatchError)
        } catch {
            toast.error(tt.scPatchError)
        }
    }

    const stanceLabel: Record<string, string> = {
        economic_buyer: tt.stanceEconomicBuyer,
        champion: tt.stanceChampion,
        influencer: tt.stanceInfluencer,
        blocker: tt.stanceBlocker,
    }

    if (!isOpen) return null

    const outcomeChoices = OUTCOMES[status] ?? []

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsSubmitting(true)

        try {
            await onUpdate(
                opportunity.id,
                status,
                notes,
                nextActionDate,
                outcomeChoices.length ? outcome || undefined : undefined
            )
            onClose()
        } catch (error) {
            Sentry.captureException(error, {
                tags: {
                    component: 'OpportunityUpdateModal',
                    opportunityId: opportunity.id
                }
            })
            toast.error(tt.updateError)
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="opportunity-update-title" tabIndex={-1} className="pw-card w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
                {/* Header */}
                <div className="border-b border-border px-6 py-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 id="opportunity-update-title" className="text-h4 font-semibold text-foreground">
                                {tt.title}
                            </h2>
                            <p className="text-sm text-muted-foreground mt-1">
                                {opportunity.customerName} • {opportunity.title}
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            aria-label={t.common.close}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="p-6 space-y-6">
                    {/* Status */}
                    <div>
                        {/* Group name + per-option state: this writes the pipeline
                            status, and selection was conveyed by colour alone. */}
                        <span id="opp-status-label" className="block text-sm font-semibold text-foreground mb-2">
                            {tt.statusLabel}
                        </span>
                        <div role="group" aria-labelledby="opp-status-label" className="grid grid-cols-2 md:grid-cols-3 gap-2">
                            {OPPORTUNITY_STATUSES.map((s) => (
                                <button
                                    key={s.value}
                                    type="button"
                                    aria-pressed={status === s.value}
                                    onClick={() => {
                                        setStatus(s.value)
                                        // Reasons are stage-scoped; carrying one across
                                        // stages would submit a reason the server drops.
                                        setOutcome('')
                                    }}
                                    className={`px-4 py-3 rounded-xl font-semibold text-sm transition-all ${status === s.value
                                            ? s.color
                                            : 'bg-muted text-muted-foreground border-2 border-transparent hover:border-border'
                                        }`}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Close reason — only meaningful once the deal is won or lost */}
                    {outcomeChoices.length > 0 && (
                        <div>
                            <label htmlFor="outcome" className="block text-sm font-semibold text-foreground mb-2">
                                {tt.outcomeLabel}
                            </label>
                            <select
                                id="outcome"
                                value={outcome}
                                onChange={(e) => setOutcome(e.target.value)}
                                className="pw-input"
                            >
                                <option value="">{tt.outcomeNone}</option>
                                {outcomeChoices.map((o) => (
                                    <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                            </select>
                            <p className="mt-2 text-xs text-muted-foreground">
                                {tt.outcomeHint}
                            </p>
                        </div>
                    )}

                    {/* Notes */}
                    <div>
                        <label htmlFor="notes" className="block text-sm font-semibold text-foreground mb-2">
                            {tt.notesLabel}
                        </label>
                        <textarea
                            id="notes"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={4}
                            className="pw-input dark:focus:border-mint"
                            placeholder={tt.notesPlaceholder}
                        />
                    </div>

                    {/* Next Action Date */}
                    <div>
                        <label htmlFor="nextActionDate" className="block text-sm font-semibold text-foreground mb-2">
                            {tt.nextActionLabel}
                        </label>
                        <input
                            type="date"
                            id="nextActionDate"
                            value={nextActionDate}
                            onChange={(e) => setNextActionDate(e.target.value)}
                            className="pw-input dark:focus:border-mint"
                        />
                    </div>

                    <div className="space-y-6 border-t border-border pt-6">
                    {/* Log note — the MEDIC discovery capture path. Separate
                        button, never submits the status form. */}
                    <div>
                        <label htmlFor="opp-log-note" className="block text-sm font-semibold text-foreground mb-2">
                            {tt.logNoteLabel}
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <textarea
                                id="opp-log-note"
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder={tt.logNotePlaceholder}
                                rows={2}
                                className="pw-input flex-1 resize-none"
                            />
                            <button
                                type="button"
                                onClick={handleLogNote}
                                disabled={savingNote || !noteDraft.trim()}
                                className="pw-secondary-button pw-btn-sm self-end disabled:opacity-50"
                            >
                                {savingNote ? tt.logNoteSaving : tt.logNoteCta}
                            </button>
                        </div>
                    </div>

                    {/* suggestQualification (§I): AI proposes rows with verbatim
                        evidence; the advisor unchecks rejects and applies. */}
                    <div>
                        <button
                            type="button"
                            onClick={handleSuggest}
                            disabled={suggesting}
                            className="pw-secondary-button pw-btn-sm disabled:opacity-50"
                        >
                            {suggesting ? tt.suggesting : tt.suggestCta}
                        </button>
                        {suggestions && (
                            <div className="mt-3 rounded-xl border border-border bg-muted p-3">
                                <p className="mb-2 text-xs text-muted-foreground">{tt.suggestReview}</p>
                                <ul className="space-y-2">
                                    {suggestions.stakeholders.map((s, i) => (
                                        <li key={`s${i}`} className="flex items-start gap-2 text-xs">
                                            <input
                                                type="checkbox"
                                                id={`sug-s${i}`}
                                                checked={!rejected.has(`s${i}`)}
                                                onChange={() => setRejected((prev) => {
                                                    const next = new Set(prev)
                                                    if (next.has(`s${i}`)) next.delete(`s${i}`)
                                                    else next.add(`s${i}`)
                                                    return next
                                                })}
                                                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                                            />
                                            <label htmlFor={`sug-s${i}`} className="min-w-0 flex-1 cursor-pointer">
                                                <span className="font-semibold text-foreground">{s.name}</span>{" "}
                                                <span className="text-muted-foreground">— {stanceLabel[s.stance] ?? s.stance}</span>
                                                <span className="mt-0.5 block text-muted-foreground">
                                                    {tt.suggestEvidence}: «{s.evidenceSnippet}»
                                                </span>
                                            </label>
                                        </li>
                                    ))}
                                    {suggestions.criteria.map((c, i) => (
                                        <li key={`c${i}`} className="flex items-start gap-2 text-xs">
                                            <input
                                                type="checkbox"
                                                id={`sug-c${i}`}
                                                checked={!rejected.has(`c${i}`)}
                                                onChange={() => setRejected((prev) => {
                                                    const next = new Set(prev)
                                                    if (next.has(`c${i}`)) next.delete(`c${i}`)
                                                    else next.add(`c${i}`)
                                                    return next
                                                })}
                                                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                                            />
                                            <label htmlFor={`sug-c${i}`} className="min-w-0 flex-1 cursor-pointer">
                                                <span className="font-semibold text-foreground">{tt.suggestCriterionLabel}:</span>{" "}
                                                <span className="text-muted-foreground">{c.label}</span>
                                                <span className="mt-0.5 block text-muted-foreground">
                                                    {tt.suggestEvidence}: «{c.evidenceSnippet}»
                                                </span>
                                            </label>
                                        </li>
                                    ))}
                                    {suggestions.pain && (
                                        <li className="flex items-start gap-2 text-xs">
                                            <input
                                                type="checkbox"
                                                id="sug-pain"
                                                checked={!rejected.has('pain')}
                                                onChange={() => setRejected((prev) => {
                                                    const next = new Set(prev)
                                                    if (next.has('pain')) next.delete('pain')
                                                    else next.add('pain')
                                                    return next
                                                })}
                                                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                                            />
                                            <label htmlFor="sug-pain" className="min-w-0 flex-1 cursor-pointer">
                                                <span className="font-semibold text-foreground">{tt.suggestPainLabel}:</span>{" "}
                                                <span className="text-muted-foreground">{suggestions.pain.summary}</span>
                                                <span className="mt-0.5 block text-muted-foreground">
                                                    {tt.suggestEvidence}: «{suggestions.pain.evidenceSnippet}»
                                                </span>
                                            </label>
                                        </li>
                                    )}
                                </ul>
                                <button
                                    type="button"
                                    onClick={handleApplySuggestions}
                                    disabled={applying}
                                    className="pw-primary-button pw-btn-sm mt-3 disabled:opacity-50"
                                >
                                    {applying ? tt.suggestApplying : tt.suggestApply}
                                </button>
                            </div>
                        )}
                    </div>

                    {/* MEDIC scorecard — read view, progressive disclosure */}
                    <details className="group">
                        <summary className="cursor-pointer list-none text-sm font-semibold text-foreground">
                            <span className="group-open:hidden">{tt.scorecardShow}</span>
                            <span className="hidden group-open:inline">{tt.scorecardHide}</span>
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{tt.scorecardTitle}</span>
                        </summary>
                        <div className="mt-2">
                            <MedicScorecard
                                medic={medicView}
                                copy={{
                                    scorecardTitle: tt.scorecardTitle,
                                    scorecardHint: tt.scorecardHint,
                                    scorecardEmpty: tt.scorecardEmpty,
                                    dimMetrics: tt.dimMetrics,
                                    dimEconomicBuyer: tt.dimEconomicBuyer,
                                    dimDecisionCriteria: tt.dimDecisionCriteria,
                                    dimDecisionProcess: tt.dimDecisionProcess,
                                    dimIdentifyPain: tt.dimIdentifyPain,
                                    dimChampion: tt.dimChampion,
                                    ratingMissing: tt.ratingMissing,
                                    ratingPartial: tt.ratingPartial,
                                    ratingSolid: tt.ratingSolid,
                                    qualifiedYes: tt.qualifiedYes,
                                    qualifiedNo: tt.qualifiedNo,
                                    complianceClear: tt.complianceClear,
                                    complianceOpen: tt.complianceOpen,
                                    scValueAtRisk: tt.scValueAtRisk,
                                    scSave: tt.scSave,
                                    scAddEb: tt.scAddEb,
                                    scEbNamePlaceholder: tt.scEbNamePlaceholder,
                                    scIdentified: tt.scIdentified,
                                }}
                                onPatch={handleMedicPatch}
                            />
                        </div>
                    </details>
                    </div>

                    {/* Actions */}
                    <div className="sticky bottom-0 -mx-6 -mb-6 flex gap-3 border-t border-border bg-card px-6 py-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="pw-soft-button flex-1"
                        >
                            {tt.cancel}
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="pw-primary-button flex-1"
                        >
                            {isSubmitting ? tt.updating : tt.updateBtn}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
