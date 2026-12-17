"use client"

/**
 * The plan's room, stated before a file is chosen (journeys audit 2026-11-25,
 * B4). With room: one quiet line. Full: what the person can do instead —
 * delete one, or see the plans — and the uploader withholds its dropzone, so
 * nobody prepares a file the server would refuse.
 *
 * Shared by /wallet/add and the onboarding uploader, so both say it the same
 * way. Figures from lib/wallet/policy-capacity.ts (the server's own count).
 */
import Link from "next/link"
import { Layers } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { capacityState, type PolicyCapacity } from "@/lib/wallet/policy-capacity"

function fill(template: string, vars: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(vars[key] ?? ""))
}

export function PolicyCapacityNotice({
    capacity,
    onSeePlans,
    className = "",
    compact = false,
}: {
    capacity: PolicyCapacity | null | undefined
    /** Opens the in-place plan chooser; without it the button links to /upgrade. */
    onSeePlans?: () => void
    className?: string
    compact?: boolean
}) {
    const { t } = useLanguage()
    const copy = t.wallet.addPolicyForm.capacity
    const state = capacityState(capacity)
    if (!state || state.kind === "unlimited") return null

    if (state.kind === "room") {
        const line = state.remaining === 1 ? copy.remainingOne : copy.remainingMany
        return (
            <p data-policy-capacity="room" className={`text-caption text-muted-foreground ${className}`}>
                {fill(line, { remaining: state.remaining, used: state.used, limit: state.limit })}
            </p>
        )
    }

    const overLimit = state.used > state.limit
    const title = overLimit ? copy.overTitle : state.limit === 1 ? copy.fullSingle : copy.fullTitle
    if (compact) return (
        <p data-policy-capacity="full" className={`text-sm leading-relaxed text-muted-foreground ${className}`}>
            {fill(title, { used: state.used, limit: state.limit })}{" "}
            <Link href="/upgrade?reason=policy_limit" className="font-semibold text-primary underline underline-offset-4 dark:text-mint">
                {copy.seePlans}
            </Link>
        </p>
    )
    return (
        <div role="status" data-policy-capacity="full" className={`pw-subcard p-4 ${className}`}>
            <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-mint" aria-hidden="true" />
                <span>{fill(title, { used: state.used, limit: state.limit })}</span>
            </p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{overLimit ? copy.overBody : copy.fullBody}</p>
            <div className="mt-3 flex flex-wrap gap-2">
                {onSeePlans ? (
                    <button type="button" onClick={onSeePlans} className="pw-primary-button">
                        {copy.seePlans}
                    </button>
                ) : (
                    <Link href="/upgrade?reason=policy_limit" className="pw-primary-button">
                        {copy.seePlans}
                    </Link>
                )}
                <Link href="/wallet" className="pw-soft-button">
                    {copy.openWallet}
                </Link>
            </div>
        </div>
    )
}
