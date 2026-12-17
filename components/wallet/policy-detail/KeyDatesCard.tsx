"use client"

import { Calendar, RefreshCw } from "lucide-react"

import { RenewalRemindersList } from "@/components/wallet/policy-detail/RenewalRemindersList"
import { SourceSnippetBox } from "@/components/ui/SourceSnippetBox"
import { GlossaryHint, type GlossaryHintData } from "@/components/insurance/GlossaryHint"
import {
    formatPolicyDate,
    parsePolicyDate,
    type PolicyRenewalEntry,
    type RenewalHistoryEntry,
} from "@/lib/wallet/policy-detail"

interface KeyDatesCardProps {
    startDate: string | null
    endDate: string | null
    /** Extracted renewal date from acordData.policy — often differs from the end date. */
    renewalDate: string | null
    /**
     * Glossary hint for "renewal", resolved server-side. Wraps the renewal-date
     * label so a policyholder can learn — at the point of reading — what renewal
     * means and what happens if a policy is not renewed. Null hides the hint.
     */
    renewalHint?: GlossaryHintData | null
    /**
     * Glossary hint for "lapse", rendered ONLY when the policy has expired — a
     * novice reading «Έληξε» rarely knows it means "no cover for new losses right
     * now". Shown at that exact moment, next to the expired status. Null hides it.
     */
    lapseHint?: GlossaryHintData | null
    /** null = no trustworthy end date — the countdown tile is hidden entirely. */
    daysLeft: number | null
    statusLabel: string
    statusColor: { bg: string; text: string; border: string }
    hasAutoRenewal: boolean
    renewalHistory: RenewalHistoryEntry[]
    renewals: PolicyRenewalEntry[]
    locale: string
    /** When provided, renders a "request renewal quote" CTA (owner only). */
    onRequestQuote?: () => void
    isRequestingQuote?: boolean
    /**
     * B2: the owner's «δεν ανανεώθηκε» on an EXPIRED policy, so the home's
     * «Έχετε ανανεωτήριο;» banner can stand down (lib/wallet/lifecycle-note.ts).
     * Passed only for the owner of an expired policy; absent → nothing renders.
     */
    notRenewed?: {
        marked: boolean
        pending: boolean
        onToggle: () => void
        copy: { mark: string; hint: string; marked: string; undo: string }
    }
    /** Document citations for the extracted dates (flag-gated feature). */
    dateSources?: {
        endDate?: { page?: number; snippet?: string }
        renewalDate?: { page?: number; snippet?: string }
    }
    sourceLabels?: { fromDocument: string; pageAbbrev: string }
    /**
     * Branch-specific renewal note from lib/insurance/content, already resolved
     * to one language by the caller. Rendered as a hedged footnote under the
     * renewal block — editorial context, not extracted data.
     */
    renewalNote?: string | null
    /** Annual/period premium — relocated here from the hero: what you pay is a
     *  term of the policy period, and the head answers identity, not price. */
    premiumAmount?: number
    premiumCurrency?: string
    premiumFrequency?: string | null
    /**
     * A17: what to say when no premium was READ (absent or ≤ 0 — the upload path
     * stores 0 for "not read"). Rendered in the unreadable-value voice with the
     * source document beside it (lib/wallet/unreadable-value.ts). Absent → the
     * tile is omitted, as before.
     */
    premiumUnread?: { label: string; documentCta: string; documentHref: string | null }
    /**
     * The page head now states the status and the countdown, once. This card
     * used to state both again — a second status chip and a «ΛΗΓΕΙ ΣΕ N ημέρες»
     * tile — which is how the page came to carry the same fact three times.
     */
    suppressStatusAndCountdown?: boolean
    copy: {
        keyDatesTitle: string
        startedOn: string
        expiresOn: string
        expiredOn: string
        renewalDateLabel: string
        renewalStatusLabel: string
        periodProgress: string
        autoRenewalNote: string
        renewalHistory: string
        noRenewalHistory: string
        expiresIn: string
        days: string
        requestQuote: string
        requestingQuote: string
        premiumLabel?: string
        paymentFrequencyLabel?: string
        premiumFrequencies?: Record<string, string>
        reminders: {
            title: string
            periodEnding: string
            daysBeforeExpiry: string
            statuses: Record<string, string>
        }
    }
}

/**
 * Key dates & renewal status: policy period timeline with elapsed progress,
 * renewal status pill, auto-renewal warning and past renewal history.
 */
export function KeyDatesCard({
    startDate,
    endDate,
    renewalDate,
    renewalHint,
    lapseHint,
    daysLeft,
    statusLabel,
    statusColor,
    hasAutoRenewal,
    renewalHistory,
    renewals,
    locale,
    onRequestQuote,
    isRequestingQuote = false,
    notRenewed,
    dateSources,
    sourceLabels,
    renewalNote,
    premiumAmount,
    premiumCurrency,
    premiumFrequency,
    premiumUnread,
    suppressStatusAndCountdown = false,
    copy,
}: KeyDatesCardProps) {
    const premiumRecorded = typeof premiumAmount === "number" && premiumAmount > 0
    const citedSource = dateSources?.renewalDate ?? dateSources?.endDate
    const start = parsePolicyDate(startDate)
    const end = parsePolicyDate(endDate)
    const hasCountdown = daysLeft !== null && end !== null
    const isExpired = hasCountdown && (daysLeft as number) < 0
    const isExpiringSoon = hasCountdown && (daysLeft as number) >= 0 && (daysLeft as number) <= 30

    const elapsedPct = (() => {
        if (!start || !end || end.getTime() <= start.getTime()) return null
        const pct = ((Date.now() - start.getTime()) / (end.getTime() - start.getTime())) * 100
        return Math.max(0, Math.min(100, Math.round(pct)))
    })()

    return (
        <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-body font-semibold text-foreground">
                    <Calendar className="h-4 w-4 text-primary dark:text-mint" />
                    {copy.keyDatesTitle}
                </h2>
                {!suppressStatusAndCountdown && (
                    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-caption font-semibold ${statusColor.bg} ${statusColor.text} ${statusColor.border}`}>
                        {copy.renewalStatusLabel}: {statusLabel}
                    </span>
                )}
            </div>

            {/* When the policy has expired, explain what that means for cover at
                the exact moment the reader sees the status — a novice rarely
                knows «Έληξε» means "no cover for new losses right now". */}
            {/* A div, not a <p>: GlossaryHint is a <details>, which HTML
                forbids inside a paragraph — the browser closed the <p> early
                and React reported a hydration mismatch on every expired policy. */}
            {isExpired && lapseHint && (
                <div className="-mt-2 mb-5 text-caption text-muted-foreground">
                    <GlossaryHint hint={lapseHint} />
                </div>
            )}

            {/* B2: «Έχετε ανανεωτήριο;» on the home leads here. The owner can
                answer «no» instead of deleting their history to silence it. */}
            {isExpired && notRenewed && (
                <div className="pw-subcard mb-5 flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-not-renewed={notRenewed.marked ? "marked" : "open"}>
                    <p className="text-caption leading-relaxed text-muted-foreground">
                        {notRenewed.marked ? notRenewed.copy.marked : notRenewed.copy.hint}
                    </p>
                    <button
                        type="button"
                        onClick={notRenewed.onToggle}
                        disabled={notRenewed.pending}
                        className="pw-soft-button shrink-0 disabled:opacity-60"
                    >
                        {notRenewed.marked ? notRenewed.copy.undo : notRenewed.copy.mark}
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="pw-subcard px-4 py-3" data-fact="policy.startDate" data-fact-value={startDate ? new Date(startDate).toISOString().slice(0, 10) : ""}>
                    <p className="mb-1 text-caption font-medium text-muted-foreground">{copy.startedOn}</p>
                    <p className="text-sm font-bold text-black dark:text-white">{formatPolicyDate(startDate, locale)}</p>
                </div>
                {/* The EXPIRY DATE is the head's, stated once. This tile
                    remains for the standalone (non-restructured) callers. */}
                {!suppressStatusAndCountdown && (
                <div className="pw-subcard px-4 py-3">
                    <p className="mb-1 text-caption font-medium text-muted-foreground">
                        {isExpired ? copy.expiredOn : copy.expiresOn}
                    </p>
                    <p className="text-sm font-bold text-black dark:text-white">{formatPolicyDate(endDate, locale)}</p>
                </div>
                )}
                {/* Countdown only with a REAL future end date — no end date,
                    no fabricated "365 days" next to a "-" expiry tile. */}
                {!suppressStatusAndCountdown && hasCountdown && !isExpired && (
                    <div
                        className={`rounded-2xl border px-4 py-3 ${
                            isExpiringSoon
                                ? "border-amber-200 bg-status-warning-tint/60 dark:border-amber-900/40"
                                : "border-black/10 bg-black/[0.03] dark:border-white/15 dark:bg-white/5"
                        }`}
                    >
                        <p className="mb-1 text-caption font-medium text-muted-foreground">{copy.expiresIn}</p>
                        <p
                            className={`text-sm font-bold ${
                                isExpiringSoon ? "text-status-warning" : "text-black dark:text-white"
                            }`}
                        >
                            {daysLeft} {copy.days}
                        </p>
                    </div>
                )}
                {/* What you pay — a term of this period, relocated out of the
                    hero, where it was a large number competing with identity. */}
                {/* A17: nothing was read — say so, in the unreadable-value voice,
                    and point at the document, the only place the figure exists. */}
                {!premiumRecorded && premiumUnread && (
                    <div className="pw-subcard px-4 py-3" data-premium-unread>
                        <p className="mb-1 text-caption font-medium text-muted-foreground">
                            {copy.premiumLabel}
                        </p>
                        <p className="text-sm italic text-muted-foreground">
                            {premiumUnread.label}
                            {premiumUnread.documentHref && (
                                <a
                                    href={premiumUnread.documentHref}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="ml-2 inline-flex min-h-11 items-center align-middle text-caption font-semibold not-italic text-primary underline underline-offset-2 dark:text-mint"
                                >
                                    {premiumUnread.documentCta}
                                </a>
                            )}
                        </p>
                    </div>
                )}
                {premiumRecorded && typeof premiumAmount === "number" && (
                    <div className="pw-subcard px-4 py-3" data-fact="policy.premiumAmount" data-fact-value={`${premiumAmount} ${premiumCurrency || "EUR"}`}>
                        <p className="mb-1 text-caption font-medium text-muted-foreground">
                            {copy.premiumLabel}
                        </p>
                        <p className="text-sm font-bold text-black dark:text-white">
                            {premiumAmount.toLocaleString(locale, { style: "currency", currency: premiumCurrency || "EUR" })}
                        </p>
                    </div>
                )}
                {premiumFrequency && copy.paymentFrequencyLabel && copy.premiumFrequencies?.[premiumFrequency] && (
                    <div className="pw-subcard px-4 py-3">
                        <p className="mb-1 text-caption font-medium text-muted-foreground">{copy.paymentFrequencyLabel}</p>
                        <p className="text-sm font-bold text-foreground">{copy.premiumFrequencies[premiumFrequency]}</p>
                    </div>
                )}
                {renewalDate && (
                    <div className="pw-subcard px-4 py-3">
                        <div className="mb-1 text-caption font-medium text-muted-foreground">
                            {renewalHint ? <GlossaryHint hint={renewalHint} /> : copy.renewalDateLabel}
                        </div>
                        <p className="text-sm font-bold text-black dark:text-white">{formatPolicyDate(renewalDate, locale)}</p>
                    </div>
                )}
            </div>

            {elapsedPct !== null && (
                <div className="mt-5">
                    <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ${isExpired ? "bg-red-400" : elapsedPct >= 90 ? "bg-amber-400" : "bg-primary dark:bg-mint"}`}
                            style={{ width: `${elapsedPct}%` }}
                        />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                        {elapsedPct}% {copy.periodProgress}
                    </p>
                </div>
            )}

            {hasAutoRenewal && (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-status-warning-tint/60 px-4 py-3 dark:border-amber-900/40">
                    <RefreshCw className="mt-0.5 h-4 w-4 flex-shrink-0 text-status-warning" />
                    <p className="text-xs font-medium leading-relaxed text-status-warning">{copy.autoRenewalNote}</p>
                </div>
            )}

            {/* Branch-specific renewal context — editorial, hedged, and kept
                plain so it never reads as an extracted date. */}
            {renewalNote && (
                <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{renewalNote}</p>
            )}

            <div className="mt-5 border-t border-black/10 pt-4 dark:border-white/10">
                <h3 className="mb-3 text-caption font-medium text-muted-foreground">{copy.renewalHistory}</h3>
                {renewalHistory.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{copy.noRenewalHistory}</p>
                ) : (
                    <ul className="space-y-2">
                        {renewalHistory.map((entry) => (
                            <li
                                key={entry.id}
                                className="rounded-xl border border-black/10 bg-black/[0.03] px-3 py-2 dark:border-white/15 dark:bg-white/5"
                            >
                                <p className="text-sm font-semibold text-black dark:text-white">
                                    {formatPolicyDate(entry.startDate, locale)} - {formatPolicyDate(entry.endDate, locale)}
                                </p>
                                {entry.sourceDocumentName ? (
                                    <p className="mt-0.5 text-xs text-muted-foreground">{entry.sourceDocumentName}</p>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {citedSource && sourceLabels && (
                <SourceSnippetBox
                    snippet={citedSource.snippet}
                    page={citedSource.page}
                    labels={sourceLabels}
                    className="mt-4"
                />
            )}

            <RenewalRemindersList renewals={renewals} locale={locale} copy={copy.reminders} />

            {onRequestQuote && (
                <div className="mt-5 border-t border-black/10 pt-4 dark:border-white/10">
                    {/* Expired policy: requesting a renewal quote IS the next
                        step — promote to the primary action. */}
                    <button
                        onClick={onRequestQuote}
                        disabled={isRequestingQuote}
                        className={
                            isExpired
                                ? "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60 cursor-pointer disabled:cursor-default sm:w-auto"
                                : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[color:var(--pw-border-control)] bg-primary/10 px-4 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/15 disabled:opacity-60 dark:bg-mint/10 dark:text-mint dark:hover:bg-mint/15 cursor-pointer disabled:cursor-default"
                        }
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRequestingQuote ? "animate-spin" : ""}`} aria-hidden />
                        {isRequestingQuote ? copy.requestingQuote : copy.requestQuote}
                    </button>
                </div>
            )}
        </div>
    )
}
