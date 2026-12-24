"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"

/**
 * A long list drawn a step at a time.
 *
 * `resetKey` is what the reader chose (filter, search, sort): a new choice
 * starts from the top again. The count is derived from it rather than reset in
 * an effect, so a changed filter never paints the old length first.
 */
export function useShowMore<T>(items: T[], first: number, resetKey = "", step = first) {
    const [state, setState] = useState({ key: resetKey, count: first })
    const count = state.key === resetKey ? state.count : first
    return {
        visible: items.slice(0, count),
        more: {
            shown: Math.min(count, items.length),
            total: items.length,
            step,
            onMore: () => setState({ key: resetKey, count: count + step }),
        },
    }
}

/** Says how much of the list is on screen, and offers the rest. Draws nothing when all of it is. */
export function ShowMore({ shown, total, step, onMore, className = "" }: ReturnType<typeof useShowMore>["more"] & { className?: string }) {
    const { language } = useLanguage()
    const copy = agentWorkspaceCopy[language]
    if (shown >= total) return null
    return (
        <div className={`flex flex-col items-center gap-1.5 ${className}`}>
            <button type="button" onClick={onMore} className="pw-soft-button">
                {copy.showMore.replace("{count}", String(Math.min(step, total - shown)))}
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
            <p role="status" className="text-caption tabular-nums text-muted-foreground">
                {copy.shownOf.replace("{shown}", String(shown)).replace("{total}", String(total))}
            </p>
        </div>
    )
}
