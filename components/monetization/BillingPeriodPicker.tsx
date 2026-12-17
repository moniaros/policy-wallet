"use client"

import { subscriptionCopy } from "@/lib/subscription-copy"
import { useLanguage } from "@/contexts/LanguageContext"

type Period = "monthly" | "annual"

export function BillingPeriodPicker({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
    const { language } = useLanguage()
    const labels = subscriptionCopy.billing
    return (
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1" role="radiogroup"
            aria-label={labels.periodLabel[language]}
            onKeyDown={event => {
                if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
                event.preventDefault()
                const next = event.key === "Home" ? "monthly" : event.key === "End" ? "annual" :
                    value === "monthly" ? "annual" : "monthly"
                event.currentTarget.querySelector<HTMLButtonElement>(`[value="${next}"]`)?.focus()
                if (next !== value) onChange(next)
            }}>
            {(["monthly", "annual"] as const).map(period => (
                <button key={period} type="button" value={period} role="radio" aria-checked={value === period}
                    tabIndex={value === period ? 0 : -1} onClick={() => onChange(period)}
                    className={`min-h-11 rounded-xl px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary ${value === period
                        ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                    {labels[period][language]}
                </button>
            ))}
        </div>
    )
}
