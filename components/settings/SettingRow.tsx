"use client"

import { type ReactNode } from "react"

interface SettingRowProps {
    label: string
    /** The current value, or an explanation when there isn't one. */
    value?: ReactNode
    /** Extra context under the value — a consequence, a caveat, a reset date. */
    hint?: ReactNode
    /** Right-hand control: an Edit button, a link, a badge. */
    action?: ReactNode
    /** Renders the value in the muted "not set yet" style. */
    muted?: boolean
    className?: string
}

/**
 * A read-only settings row: label, current value, one action.
 *
 * The action sits beside the value and wraps under it when the two do not fit:
 * stacking every row on a phone doubled the page for a one-word button.
 */
export function SettingRow({ label, value, hint, action, muted = false, className = "" }: SettingRowProps) {
    return (
        <div
            className={`flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 py-3.5 ${className}`}
        >
            <div className="min-w-0 flex-1 basis-40">
                <p className="text-caption font-medium text-muted-foreground">{label}</p>
                {value !== undefined && (
                    <p
                        className={`mt-0.5 text-sm [overflow-wrap:anywhere] ${
                            muted ? "text-muted-foreground" : "font-semibold text-foreground"
                        }`}
                    >
                        {value}
                    </p>
                )}
                {hint && <p className="mt-1 text-caption leading-snug text-muted-foreground">{hint}</p>}
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    )
}
