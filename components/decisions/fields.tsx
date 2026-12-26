"use client"

import { useId, useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { parseAmount } from "@/lib/decisions/amount"
import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { decisionCopy } from "@/lib/i18n/decision-tools"

/** Money in the reader's locale, with cents only when there are any. */
export function useMoney(currency = "EUR") {
    const { language } = useLanguage()
    const copy = decisionCopy[language].form
    const money = (value: number) => formatCurrency(value, language, { currency, decimals: Number.isInteger(value) ? 0 : 2 })
    const range = ({ min, max }: { min: number; max: number }) => (min === max ? money(max) : copy.between.replace("{min}", money(min)).replace("{max}", money(max)))
    return { money, range }
}

export const Label = ({ htmlFor, children }: { htmlFor: string; children: ReactNode }) => (
    <label htmlFor={htmlFor} className="mb-1 block text-caption font-semibold text-foreground">{children}</label>
)

/** An amount typed by hand; grouped for reading while it is not being edited. */
export function AmountField({ label, value, onChange, hint, currency = "EUR" }: { label: string; value: number | null; onChange: (value: number | null) => void; hint?: string; currency?: string }) {
    const { language } = useLanguage()
    const id = useId()
    const [text, setText] = useState<string | null>(null)
    const shown = (v: number) => formatNumber(v, language, { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })
    return (
        <div className="min-w-0">
            <Label htmlFor={id}>{label}</Label>
            <div className="relative">
                <input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    className="pw-input pw-input-sm w-full !pr-12 text-base tabular-nums sm:text-sm"
                    value={text ?? (value === null ? "" : shown(value))}
                    onFocus={() => setText(value === null ? "" : shown(value))}
                    onChange={(event) => { setText(event.target.value); onChange(parseAmount(event.target.value)) }}
                    onBlur={() => setText(null)}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                />
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted-foreground">{currency === "EUR" ? "€" : currency}</span>
            </div>
            {hint && <p id={`${id}-hint`} className="mt-1 text-caption text-muted-foreground">{hint}</p>}
        </div>
    )
}

export function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
    const id = useId()
    return (
        <div className="min-w-0">
            <Label htmlFor={id}>{label}</Label>
            <select id={id} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={value} onChange={(event) => onChange(event.target.value as T)}>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
        </div>
    )
}

export function ChoiceCards<T extends string>({ legend, value, options, onChange }: { legend: string; value: T | null; options: readonly { value: T; name: string; lead: string }[]; onChange: (value: T) => void }) {
    const name = useId()
    return (
        <fieldset>
            <legend className="sr-only">{legend}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
                {options.map((option) => (
                    <label key={option.value} className="pw-subcard flex min-h-11 cursor-pointer items-start gap-3 p-3 has-[:checked]:outline has-[:checked]:outline-2 has-[:checked]:outline-primary">
                        <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                        <span className="min-w-0">
                            <span className="block text-sm font-semibold text-foreground">{option.name}</span>
                            <span className="block text-caption text-muted-foreground">{option.lead}</span>
                        </span>
                    </label>
                ))}
            </div>
        </fieldset>
    )
}

export function DueAndNote({ due, note, today, onDue, onNote }: { due: string; note: string; today: string; onDue: (value: string) => void; onNote: (value: string) => void }) {
    const { language } = useLanguage()
    const copy = decisionCopy[language].form
    const id = useId()
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <div>
                <Label htmlFor={`${id}-due`}>{copy.due} <span className="font-normal text-muted-foreground">({copy.optional})</span></Label>
                <input id={`${id}-due`} type="date" min={today} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={due} onChange={(event) => onDue(event.target.value)} aria-describedby={`${id}-due-help`} />
                <p id={`${id}-due-help`} className="mt-1 text-caption text-muted-foreground">{copy.dueHelp}</p>
            </div>
            <div>
                <Label htmlFor={`${id}-note`}>{copy.note} <span className="font-normal text-muted-foreground">({copy.optional})</span></Label>
                <textarea id={`${id}-note`} rows={2} maxLength={500} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={note} onChange={(event) => onNote(event.target.value)} />
            </div>
        </div>
    )
}

/** Runs a server action and says what happened, including when the network does not answer. */
export function useSave() {
    const { language } = useLanguage()
    const copy = decisionCopy[language].form
    const [busy, start] = useTransition()
    const run = (work: () => Promise<{ success: boolean }>, after?: () => void) => start(async () => {
        const result = await work().catch(() => ({ success: false }))
        if (result.success) { toast.success(copy.saved); after?.() } else toast.error(copy.failed)
    })
    return { busy, run }
}
