"use client"

import Link from "next/link"
import { useState } from "react"
import { ChevronDown, ChevronUp, EyeOff, Lightbulb, MessageSquare } from "lucide-react"

import { firstSentence, type GapReportItem } from "@/lib/wallet/gap-report"
import { provenanceCitation } from "@/lib/gaps/provenance"
import { provenanceLabelWithCitation } from "@/components/gaps/provenance-label"
import { getTranslations } from "@/lib/i18n"
import { MECHANIC_CHIP_KEY } from "./chips"

interface GapCardProps {
    item: GapReportItem
    lang: "el" | "en"
    copy: {
        mechanicChip: Record<string, string>
        /** Evidence-ladder labels: probable / confirmed / validated. */
        validationChip: Record<string, string>
        expand: string
        collapse: string
        recommendation: string
        hide: string
        sending: string
        notifyAgent: string
    }
    onIgnore?: (ids: string[]) => void
    onNotify?: (id: string) => void
    ignoring: boolean
    notifying: boolean
}

/**
 * One gap, collapsed to ~3 lines (title + one-liner + mechanic chip);
 * expanding reveals the full explanation and the nested coverage proposal.
 * Neutral styling by design — severity values are unvalidated and never
 * surface here.
 */
export function GapCard({ item, lang, copy, onIgnore, onNotify, ignoring, notifying }: GapCardProps) {
    const [expanded, setExpanded] = useState(false)

    const title = lang === "el" ? item.content.titleEl : item.content.titleEn
    const explanation =
        lang === "el"
            ? item.aiExplanationEl || item.aiExplanation
            : item.aiExplanation || item.aiExplanationEl
    const suggestion =
        lang === "el"
            ? item.aiSuggestionEl || item.aiSuggestion
            : item.aiSuggestion || item.aiSuggestionEl
    const mechanicLabel = copy.mechanicChip[MECHANIC_CHIP_KEY[item.content.mechanic]]
    // Evidence ladder: an AI-detected gap says «Πιθανό» until an advisor confirms
    // it — the honesty chip that separates a probable finding from a validated
    // recommendation (never "MEDIC" in customer-facing copy).
    const validationLabel = item.reportable
        ? copy.validationChip[item.validationState ?? "probable"]
        : getTranslations(lang).provenance.underReview
    // F5: a classified requirement never renders without the law and article it
    // rests on. An under-review finding carries no line here — its section
    // heading already discloses the state.
    const canAsk = item.reportable && onNotify
    const citation = provenanceCitation(item.slug)
    const citationLine = citation ? provenanceLabelWithCitation(item.slug, lang, getTranslations(lang).provenance) : null

    return (
        <div className="pw-subcard transition-colors">
            <button
                type="button"
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
                /* The control sits UNDER the text on a phone: beside it, «Περισσότερα»
                   took a third of a 320px card and the title wrapped one word a line. */
                className="flex w-full flex-col gap-2 p-4 text-left sm:flex-row sm:items-start sm:gap-3"
            >
                <div className="w-full min-w-0 sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
                        <span className="rounded-full bg-background px-2 py-0.5 text-caption font-medium text-foreground/80">
                            {mechanicLabel}
                        </span>
                        {validationLabel && (
                            <span
                                className={
                                    item.validationState === "validated"
                                        ? "rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-caption font-semibold text-primary dark:border-primary/35 dark:bg-primary/15 dark:text-mint"
                                        : item.validationState === "confirmed"
                                          ? "rounded-full border border-primary/25 bg-primary/5 px-2 py-0.5 text-caption font-semibold text-primary/90 dark:border-primary/30 dark:bg-primary/10 dark:text-mint/90"
                                          : "rounded-full bg-background px-2 py-0.5 text-caption font-medium text-foreground/80"
                                }
                            >
                                {validationLabel}
                            </span>
                        )}
                    </div>
                    {citationLine && (
                        <p data-fact="gap.citation" data-provenance-citation={item.slug} className="mt-1 text-caption text-muted-foreground">
                            {citationLine}
                        </p>
                    )}
                    {!expanded && explanation && (
                        <p className="mt-1 text-caption leading-relaxed text-foreground/80">
                            {firstSentence(explanation)}
                        </p>
                    )}
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary dark:text-mint">
                    {expanded ? copy.collapse : copy.expand}
                    {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
            </button>

            {expanded && (
                <div className="border-t border-border px-4 pb-4 pt-3">
                    {explanation && (
                        <p className="text-sm leading-relaxed text-foreground">{explanation}</p>
                    )}

                    {suggestion && (
                        <div className="mt-3 border-l-2 border-primary pl-3 dark:border-mint">
                            <div className="flex items-start gap-2">
                                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-mint" />
                                <div>
                                    <p className="mb-1 text-caption font-semibold text-foreground">
                                        {copy.recommendation}
                                    </p>
                                    <p className="text-sm leading-relaxed text-foreground/80">{suggestion}</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {(onIgnore || canAsk) && <div className="mt-3 flex flex-wrap justify-end gap-2">
                        {onIgnore && <button
                            type="button"
                            onClick={() => onIgnore([item.id, ...item.duplicateIds])}
                            disabled={ignoring}
                            className="flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-caption font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                        >
                            <EyeOff className="h-3.5 w-3.5" />
                            {copy.hide}
                        </button>}
                        {canAsk && item.openThreadId ? (
                            <Link
                                className="pw-soft-button min-h-11 max-w-full text-center"
                                href={`/collaboration/threads/${encodeURIComponent(item.openThreadId)}`}
                            >
                                <MessageSquare className="size-4 shrink-0" aria-hidden />
                                {getTranslations(lang).analysis.actions.openThread}
                            </Link>
                        ) : canAsk && <button
                            type="button"
                            onClick={() => canAsk(item.id)}
                            disabled={notifying}
                            className="pw-soft-button bg-background disabled:opacity-50"
                        >
                            <MessageSquare className="h-3.5 w-3.5" />
                            {notifying ? copy.sending : copy.notifyAgent}
                        </button>}
                    </div>}
                </div>
            )}
        </div>
    )
}
