"use client"

import { useId, useState, useTransition } from "react"
import Link from "next/link"
import { ChevronDown } from "lucide-react"
import { toast } from "sonner"
import { saveLossFigures } from "@/app/(protected)/protection/risk-actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { parseEuros } from "@/lib/risk/amount"
import { DEFAULT_INPUT, isPeril, type Household, type LossInput, type LossResult } from "@/lib/risk/loss-test"
import { amountOf, concerns, inputKey, lossSubject, testSubject } from "@/lib/risk/loss-view"
import { LOSS_EVENTS, type LossEvent } from "@/lib/risk/policy-facts"
import type { RiskWorkspace } from "@/lib/risk/workspace"
import { cn } from "@/lib/utils"

const HOUSEHOLD = ["income", "savings", "mortgage", "loans"] as const
type Inputs = Record<string, LossInput>

/** Money typed by hand. Grouped while it is not being edited, so «180000» reads «180.000». */
function MoneyField({ label, value, onChange, hint, placeholder }: { label: string; value: number | null; onChange: (value: number | null) => void; hint?: string; placeholder?: string }) {
    const { language } = useLanguage()
    const id = useId()
    const [text, setText] = useState<string | null>(null)
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="mb-1 block text-caption font-semibold text-foreground">{label}</label>
            <div className="relative">
                <input
                    id={id}
                    inputMode="numeric"
                    autoComplete="off"
                    className="pw-input pw-input-sm w-full !pr-9 text-base tabular-nums sm:text-sm"
                    placeholder={placeholder}
                    value={text ?? (value === null ? "" : formatNumber(value, language))}
                    onFocus={() => setText(value === null ? "" : String(value))}
                    onChange={(event) => { setText(event.target.value); onChange(parseEuros(event.target.value)) }}
                    onBlur={() => setText(null)}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                />
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted-foreground">€</span>
            </div>
            {hint && <p id={`${id}-hint`} className="mt-1 text-caption text-muted-foreground">{hint}</p>}
        </div>
    )
}

function Choice({ label, value, options, onChange }: { label: string; value: number; options: { value: number; label: string }[]; onChange: (value: number) => void }) {
    const id = useId()
    return (
        <div className="min-w-0">
            <p id={id} className="mb-1 text-caption font-semibold text-foreground">{label}</p>
            <div role="group" aria-labelledby={id} className="pw-segmented">
                {options.map((option) => (
                    <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)} className="pw-segment min-h-11 tabular-nums">
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    )
}

/** «12.000 €» or «0 € έως 12.000 €». */
export function useRange() {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].loss
    const money = (value: number) => formatCurrency(value, language)
    return ({ min, max }: { min: number; max: number }) => (min === max ? money(max) : copy.between.replace("{min}", money(min)).replace("{max}", money(max)))
}

/** The loss as one bar: what is stated as paid, what may be paid, savings, and what is left. */
function LossBar({ result }: { result: LossResult }) {
    const loss = result.loss || 1
    const uncertain = result.paid.max - result.paid.min
    // The worst reading, so the uncertain part is drawn inside what may be left.
    const left = result.left.max
    const parts = [
        { key: "paid", value: result.paid.min, className: "bg-primary" },
        { key: "savings", value: result.savings, className: "bg-neutral-400 dark:bg-neutral-500" },
        { key: "left", value: left, className: uncertain > 0 ? "bg-status-warning/60" : "bg-status-warning" },
    ]
    return (
        <div aria-hidden="true" className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            {parts.filter((p) => p.value > 0).map((p) => <span key={p.key} className={cn("h-full", p.className)} style={{ width: `${(p.value / loss) * 100}%` }} />)}
        </div>
    )
}

export function LossTest({ workspace, customerId, policyHref }: { workspace: RiskWorkspace; customerId?: string; /** Path before a policy's id. */ policyHref: string }) {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].loss
    const range = useRange()
    const money = (value: number) => formatCurrency(value, language)
    const [household, setHousehold] = useState<Household>(workspace.figures ?? workspace.household)
    const [inputs, setInputs] = useState<Inputs>((workspace.figures?.inputs ?? {}) as Inputs)
    const [chosen, setChosen] = useState<Partial<Record<LossEvent, string>>>({})
    const [open, setOpen] = useState<LossEvent | null>(null)
    const [dirty, setDirty] = useState(false)
    const [saving, startSaving] = useTransition()

    const change = (key: string, value: LossInput) => { setInputs((now) => ({ ...now, [key]: { ...now[key], ...value } })); setDirty(true) }
    const save = () => startSaving(async () => {
        const result = await saveLossFigures({ customerId, figures: { ...household, inputs } }).catch(() => ({ success: false }))
        if (result.success) { setDirty(false); toast.success(copy.saved) } else toast.error(copy.saveFailed)
    })

    const shown = LOSS_EVENTS.filter((event) => concerns(event, workspace))
    const other = LOSS_EVENTS.filter((event) => !shown.includes(event))

    const card = (event: LossEvent) => {
        const subject = lossSubject(event, workspace.policies, chosen[event])
        const input = inputs[subject.key] ?? {}
        const result = testSubject(subject, household, inputs)
        const { amount, fromPolicy } = amountOf(subject, inputs)
        const isOpen = open === event
        const text = copy.events_[event]
        const typed = event !== "death" && event !== "workStop"
        const months = household.income && result.left.max > 0 ? Math.round((result.left.max / household.income) * 12) : 0
        const setAmount = (value: number | null) => {
            // One building, one rebuilding cost, whichever of the three events it was typed in.
            if (isPeril(event)) for (const peril of LOSS_EVENTS.filter(isPeril)) change(inputKey(peril, subject.policies[0]?.id), { amount: value })
            else change(subject.key, { amount: value })
        }
        return (
            <li key={event} className="pw-card overflow-hidden" data-event={event}>
                <h3>
                    <button type="button" aria-expanded={isOpen} aria-controls={`loss-${event}`} onClick={() => setOpen(isOpen ? null : event)}
                        className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 text-left sm:px-5">
                        <span className="min-w-0 flex-1 basis-48">
                            <span className="block text-sm font-semibold text-foreground">{text.name}</span>
                            <span className="block text-caption font-normal text-muted-foreground">{text.lead}</span>
                        </span>
                        <span className={cn("flex items-center gap-3", result.loss !== null && "max-sm:w-full max-sm:justify-between")}>
                            {result.loss !== null && (
                                <span className="sm:text-right">
                                    <span className="block text-caption font-normal text-muted-foreground">{copy.left}</span>
                                    <span className="block text-sm font-semibold tabular-nums text-foreground">{range(result.left)}</span>
                                </span>
                            )}
                            <ChevronDown aria-hidden="true" className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                        </span>
                        {result.loss !== null && <span className="block w-full"><LossBar result={result} /></span>}
                    </button>
                </h3>
                {isOpen && (
                    <div id={`loss-${event}`} className="space-y-4 border-t border-border p-4 sm:px-5">
                        <div className="grid gap-4 sm:grid-cols-2">
                            {subject.choices.length > 1 && (
                                <label className="min-w-0 text-caption font-semibold text-foreground">
                                    <span className="mb-1 block">{copy.which}</span>
                                    <select className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" value={subject.policies[0]?.id} onChange={(e) => setChosen((now) => ({ ...now, [event]: e.target.value }))}>
                                        {subject.choices.map((policy) => <option key={policy.id} value={policy.id}>{policy.title}</option>)}
                                    </select>
                                </label>
                            )}
                            {typed && (
                                <MoneyField
                                    label={isPeril(event) ? copy.building : event === "car" ? copy.car : event === "hospital" ? copy.bill : event === "liability" ? copy.claim : event === "cyber" ? copy.stolen : copy.monthlyCosts}
                                    value={amount} onChange={setAmount} hint={fromPolicy ? copy.fromPolicy : undefined}
                                />
                            )}
                            {isPeril(event) && <Choice label={copy.share} value={input.share ?? DEFAULT_INPUT.share} onChange={(share) => change(subject.key, { share })}
                                options={[10, 25, 50, 100].map((value) => ({ value, label: value === 100 ? copy.whole : formatNumber(value / 100, language, { style: "percent" }) }))} />}
                            {event === "death" && <Choice label={copy.years} value={input.years ?? DEFAULT_INPUT.years} onChange={(years) => change(subject.key, { years })}
                                options={[1, 3, 5, 10].map((value) => ({ value, label: String(value) }))} />}
                            {(event === "workStop" || event === "business") && <Choice label={copy.months} value={input.months ?? DEFAULT_INPUT.months} onChange={(value) => change(subject.key, { months: value })}
                                options={[3, 6, 12, 24].map((value) => ({ value, label: String(value) }))} />}
                        </div>

                        {result.loss === null
                            ? <p role="status" className="text-sm text-muted-foreground">{copy.needs[result.needs[0]]}</p>
                            : (
                                <div role="status" className="space-y-3">
                                    <dl className="divide-y divide-border text-sm">
                                        {[
                                            { label: copy.cost, value: money(result.loss), swatch: "" },
                                            { label: result.paid.min === result.paid.max ? copy.policies : copy.policiesUpTo, value: range(result.paid), swatch: "bg-primary" },
                                            ...(result.savingsKnown ? [{ label: copy.yours, value: money(result.savings), swatch: "bg-neutral-400 dark:bg-neutral-500" }] : []),
                                            { label: copy.left, value: range(result.left), swatch: "bg-status-warning" },
                                        ].map((row) => (
                                            <div key={row.label} className="flex items-baseline justify-between gap-4 py-2">
                                                <dt className="flex items-center gap-2 text-muted-foreground">{row.swatch && <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", row.swatch)} />}{row.label}</dt>
                                                <dd className="text-right font-semibold tabular-nums text-foreground">{row.value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                    <p className="text-sm text-foreground">
                                        {result.left.max === 0 ? copy.nothingLeft : months >= 2 ? copy.leftMonths.replace("{months}", formatNumber(months, language)) : null}
                                    </p>
                                </div>
                            )}

                        <div className="space-y-2">
                            <h4 className="text-caption font-semibold text-foreground">{copy.howFigured}</h4>
                            <ul className="space-y-2 text-caption leading-relaxed text-muted-foreground">
                                {result.parts.length > 1 && result.parts.map((part) => <li key={part.key}>{copy.parts[part.key]}: <span className="tabular-nums">{money(part.amount)}</span></li>)}
                                {result.payments.map((payment) => (
                                    <li key={payment.id} className="pw-subcard p-3">
                                        <Link href={`${policyHref}${payment.id}`} className="inline-flex min-h-6 items-center font-semibold text-foreground hover:underline [overflow-wrap:anywhere]">{payment.title}</Link>
                                        <span className="block">{copy.states[payment.state]}{result.loss !== null && <> · <span className="tabular-nums">{range(payment)}</span></>}</span>
                                        {payment.notes.map((note) => <span key={note} className="block">{copy.notes[note]}</span>)}
                                    </li>
                                ))}
                                {subject.policies.length === 0 && <li>{copy.noPolicy}</li>}
                                {result.loss !== null && !result.savingsKnown && <li>{copy.savingsUnknown}</li>}
                            </ul>
                        </div>
                    </div>
                )}
            </li>
        )
    }

    return (
        <div className="space-y-5">
            <section aria-labelledby="loss-figures" className="pw-card pw-pad space-y-4">
                <div>
                    <h2 id="loss-figures" className="text-body-lg font-semibold text-foreground">{copy.figures}</h2>
                    <p className="mt-1 text-caption text-muted-foreground">{copy.figuresLead}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {HOUSEHOLD.map((key) => (
                        <MoneyField key={key} label={copy[key]} value={household[key]} placeholder={copy.figuresUnknown}
                            onChange={(value) => { setHousehold((now) => ({ ...now, [key]: value })); setDirty(true) }} />
                    ))}
                </div>
            </section>

            <section aria-labelledby="loss-events" className="space-y-3">
                <h2 id="loss-events" className="text-body-lg font-semibold text-foreground">{copy.events}</h2>
                <ul className="space-y-3">{shown.map(card)}</ul>
            </section>

            {other.length > 0 && (
                <details className="group">
                    <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                        {copy.notOwned}<ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
                    </summary>
                    <ul className="mt-3 space-y-3">{other.map(card)}</ul>
                </details>
            )}

            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={save} disabled={saving || !dirty} aria-busy={saving} className="pw-primary-button max-sm:w-full">{saving ? copy.saving : copy.save}</button>
                {dirty && !saving && <p role="status" className="text-caption text-muted-foreground">{copy.unsaved}</p>}
            </div>
            <div className="max-w-prose space-y-1 text-caption leading-relaxed text-muted-foreground">
                {workspace.lapsed > 0 && <p>{copy.lapsed.replace("{count}", String(workspace.lapsed))}</p>}
                <p>{copy.basis}</p>
            </div>
        </div>
    )
}
