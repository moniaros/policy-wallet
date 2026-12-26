"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import {
    ArrowRight, Activity, Briefcase, CalendarPlus, Car, Check, Copy, Droplets, Flame, Hospital, House, Scale, ShieldAlert, Users, type LucideIcon,
} from "lucide-react"
import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { lossBandCopy } from "@/lib/i18n/loss-band"
import { lossCheckCopy } from "@/lib/i18n/loss-check"
import {
    COVER_ANSWERS, DEFAULT_INPUT, EMPTY_HOUSEHOLD, answersFor, checkLoss, hasFigures, openQuestion, ownPart, parseOwnShare, testedEvents, toFigures, usesAmount, usesOwnShare,
    type EventAnswers, type LossAnswers,
} from "@/lib/loss-check/model"
import { keepLossFigures } from "@/lib/loss-check/storage"
import { trackLandingEvent } from "@/lib/landing/analytics"
import { parseEuros } from "@/lib/risk/amount"
import { TREATMENTS, type Treatment } from "@/lib/risk/decisions"
import { isPeril, type Household } from "@/lib/risk/loss-test"
import { LOSS_EVENTS, type LossEvent } from "@/lib/risk/policy-facts"
import { authHref } from "@/lib/seo/locale-links"
import { cn } from "@/lib/utils"
import { lookAgainFile } from "@/lib/wallet/review-tools"

type Locale = "el" | "en"

const ICONS: Record<LossEvent, LucideIcon> = {
    earthquake: House, flood: Droplets, fire: Flame, car: Car, death: Users, workStop: Activity,
    hospital: Hospital, liability: Scale, cyber: ShieldAlert, business: Briefcase,
}

/** Typed by hand; grouped while it is not being edited, so «180000» reads «180.000». */
function Amount({ label, hint, value, onChange, locale, unit = "€" }: { label: string; hint?: string; value: number | null; onChange: (value: number | null) => void; locale: Locale; unit?: string }) {
    const id = useId()
    const [text, setText] = useState<string | null>(null)
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="mb-1.5 block text-body-sm font-semibold text-foreground">{label}</label>
            <div className="relative">
                <input
                    id={id} inputMode="numeric" autoComplete="off" className="pw-input w-full !pr-10 text-base tabular-nums"
                    value={text ?? (value === null ? "" : formatNumber(value, locale))}
                    onFocus={() => setText(value === null ? "" : String(value))}
                    onChange={(event) => { setText(event.target.value); onChange(parseEuros(event.target.value)) }}
                    onBlur={() => setText(null)}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                />
                {unit && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted-foreground">{unit}</span>}
            </div>
            {hint && <p id={`${id}-hint`} className="mt-1.5 text-body-sm text-muted-foreground">{hint}</p>}
        </div>
    )
}

/** One answer out of a few, as pills that wrap on a phone. */
function Pills<T extends string | number>({ label, hideLabel, value, options, onChange }: { label: string; hideLabel?: boolean; value: T | undefined; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
    const name = useId()
    return (
        <fieldset className="min-w-0">
            <legend className={cn("mb-1.5 text-body-sm font-semibold text-foreground", hideLabel && "sr-only")}>{label}</legend>
            <div className="flex flex-wrap gap-2">
                {options.map((option) => (
                    <label key={option.value} className={cn(
                        "inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-body-sm font-semibold tabular-nums transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary",
                        option.value === value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/40",
                    )}>
                        <input type="radio" name={name} className="sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
                        {option.label}
                    </label>
                ))}
            </div>
        </fieldset>
    )
}

const panel = "rounded-2xl border border-border bg-card p-5 sm:p-7"
const heading = "text-title font-semibold tracking-tight text-foreground"

export function LossCheck({ locale }: { locale: Locale }) {
    const copy = lossCheckCopy[locale]
    const { names } = lossBandCopy[locale]
    const [event, setEvent] = useState<LossEvent | null>(null)
    const [answers, setAnswers] = useState<LossAnswers>({})
    const [household, setHousehold] = useState<Household>(EMPTY_HOUSEHOLD)
    const [treatment, setTreatment] = useState<Partial<Record<LossEvent, Treatment>>>({})
    const [days, setDays] = useState(30)
    const [copied, setCopied] = useState<"copied" | "failed" | null>(null)
    const title = useRef<HTMLHeadingElement>(null)
    const moved = useRef(false)
    const finished = useRef(false)

    // A link from an insurance page opens its own event. Read after mount, so the
    // page itself stays static.
    useEffect(() => {
        const asked = new URLSearchParams(window.location.search).get("event")
        const found = LOSS_EVENTS.find((e) => e === asked)
        if (found) setEvent(found)
        // «Back» on a phone returns to the list, not to the previous page. The
        // address never names the event someone picked, only the history entry does.
        const back = (entry: PopStateEvent) => {
            moved.current = true
            setCopied(null)
            setEvent(LOSS_EVENTS.find((e) => e === entry.state?.lossEvent) ?? null)
        }
        window.addEventListener("popstate", back)
        return () => window.removeEventListener("popstate", back)
    }, [])

    useEffect(() => {
        if (!moved.current) return
        title.current?.focus({ preventScroll: true })
        title.current?.scrollIntoView({ block: "start" })
    }, [event])

    const result = event ? checkLoss(event, household, answers) : null
    const answered = result !== null && result.loss !== null && event !== null && answers[event]?.cover !== undefined

    useEffect(() => {
        if (!answered || finished.current) return
        finished.current = true
        // That a test was finished, never which one or with what amounts.
        trackLandingEvent("loss_check_finished", { locale })
    }, [answered, locale])

    const open = (next: LossEvent | null) => {
        moved.current = true
        setEvent(next)
        setCopied(null)
        window.history.pushState({ lossEvent: next }, "", window.location.pathname)
    }

    if (!event || !result) {
        return (
            <section aria-labelledby="loss-pick" data-private="" data-sentry-block="">
                <h2 id="loss-pick" ref={title} tabIndex={-1} className={cn(heading, "mb-5 scroll-mt-32 focus:outline-none")}>{copy.pick}</h2>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {LOSS_EVENTS.map((id) => {
                        const Icon = ICONS[id]
                        return (
                            <li key={id}>
                                <button type="button" onClick={() => open(id)} className="flex h-full w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="h-5 w-5" strokeWidth={1.75} /></span>
                                    <span className="min-w-0">
                                        <span className="block text-body-lg font-semibold text-foreground">{names[id]}</span>
                                        <span className="block text-body-sm text-muted-foreground">{copy.events[id].lead}</span>
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            </section>
        )
    }

    const text = copy.events[event]
    const mine = answersFor(event, answers)
    const money = (value: number) => formatCurrency(value, locale)
    const range = ({ min, max }: { min: number; max: number }) => (min === max ? money(max) : copy.result.between.replace("{min}", money(min)).replace("{max}", money(max)))
    const change = (value: Partial<EventAnswers>) => setAnswers((now) => {
        const next = { ...now, [event]: { ...now[event], ...value } }
        // The rebuilding cost belongs to the building, not to the event it was typed in.
        if (value.amount !== undefined && isPeril(event)) for (const peril of LOSS_EVENTS.filter(isPeril)) if (next[peril]) next[peril] = { ...next[peril], amount: value.amount }
        return next
    })
    const setMoney = (key: keyof Household) => (value: number | null) => setHousehold((now) => ({ ...now, [key]: value }))
    const known = mine.cover === "yes" || mine.cover === "unsure"
    const undecided = openQuestion(event, answers, result)
    const own = ownPart(result)
    const swing = own.max - own.min
    const spare = (household.savings ?? 0) - own.max
    const months = household.income && own.max > 0 ? Math.round((own.max / household.income) * 12) : 0
    const quote = mine.cover === "none"
    const loss = result.loss ?? 0
    const share = parseOwnShare(mine.ownShare, event)
    const notes = result.payments[0]?.notes ?? []
    const tested = testedEvents(household, answers)
    const options = TREATMENTS.filter((t) => text.steps[t])
    const chosen = treatment[event]
    const figures = toFigures(household, answers)
    const keep = () => { if (hasFigures(figures)) keepLossFigures(figures) }

    const copyQuestions = async () => {
        try {
            await navigator.clipboard.writeText([quote ? copy.ask.quoteOpening : copy.ask.opening, ...text.ask.map((q, i) => `${i + 1}. ${q}`)].join("\n"))
            setCopied("copied")
        } catch {
            setCopied("failed")
        }
    }
    const download = () => {
        const file = lookAgainFile(days, copy.decide.calendarTitle, copy.decide.calendarText, locale === "en" ? "/en/loss-test" : "/loss-test")
        const url = URL.createObjectURL(new Blob([file], { type: "text/calendar;charset=utf-8" }))
        const link = document.createElement("a")
        link.href = url
        link.download = "policywallet.ics"
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    // Income, loans and what a policy lacks: no error recording may carry them.
    return (
        <div data-private="" data-sentry-block="">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                <h2 ref={title} tabIndex={-1} className="scroll-mt-32 text-h3 font-semibold tracking-tight text-foreground focus:outline-none">{names[event]}</h2>
                <button type="button" onClick={() => open(null)} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{copy.change}</button>
            </div>

            <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
                <div className={cn(panel, "space-y-7")}>
                    <section aria-labelledby="loss-amounts" className="space-y-4">
                        <h3 id="loss-amounts" className={heading}>{copy.amounts}</h3>
                        {usesAmount(event) && <Amount key={`${event}-amount`} locale={locale} label={text.amount!} hint={text.amountHint} value={mine.amount ?? null} onChange={(amount) => change({ amount })} />}
                        {!usesAmount(event) && <Amount locale={locale} label={copy.fields.income} value={household.income} onChange={setMoney("income")} />}
                        {event === "death" && (
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Amount locale={locale} label={copy.fields.mortgage} value={household.mortgage} onChange={setMoney("mortgage")} />
                                <Amount locale={locale} label={copy.fields.loans} value={household.loans} onChange={setMoney("loans")} />
                            </div>
                        )}
                        {isPeril(event) && <Pills label={copy.fields.share} value={mine.share ?? DEFAULT_INPUT.share} onChange={(value) => change({ share: value })}
                            options={[10, 25, 50, 100].map((value) => ({ value, label: value === 100 ? copy.fields.whole : formatNumber(value / 100, locale, { style: "percent" }) }))} />}
                        {event === "death" && <Pills label={copy.fields.years} value={mine.years ?? DEFAULT_INPUT.years} onChange={(years) => change({ years })}
                            options={[1, 3, 5, 10].map((value) => ({ value, label: String(value) }))} />}
                        {(event === "workStop" || event === "business") && <Pills label={copy.fields.months} value={mine.months ?? DEFAULT_INPUT.months} onChange={(value) => change({ months: value })}
                            options={[3, 6, 12, 24].map((value) => ({ value, label: String(value) }))} />}
                        <Amount locale={locale} label={copy.fields.savings} hint={copy.fields.savingsHint} value={household.savings} onChange={setMoney("savings")} />
                    </section>

                    <section aria-labelledby="loss-policy" className="space-y-4 border-t border-border pt-6">
                        <h3 id="loss-policy" className={heading}>{copy.policy}</h3>
                        <Pills label={copy.policy} hideLabel value={mine.cover} onChange={(cover) => change({ cover })} options={COVER_ANSWERS.map((value) => ({ value, label: copy.covers[value] }))} />
                        {known && (
                            <div className="grid items-start gap-4 sm:grid-cols-2">
                                {event === "workStop"
                                    ? <Amount locale={locale} label={text.limit} hint={copy.fields.limitHint} value={mine.perMonth ?? null} onChange={(perMonth) => change({ perMonth })} />
                                    : <Amount key={`${event}-limit`} locale={locale} label={text.limit} hint={copy.fields.limitHint} value={mine.limit ?? null} onChange={(limit) => change({ limit })} />}
                                {event === "workStop" && <Amount locale={locale} unit="" label={copy.fields.waitingDays} value={mine.waitingDays ?? null} onChange={(waitingDays) => change({ waitingDays })} />}
                                {usesOwnShare(event) && (
                                    <div className="min-w-0">
                                        <label htmlFor="loss-own-share" className="mb-1.5 block text-body-sm font-semibold text-foreground">{copy.fields.ownShare}</label>
                                        <input id="loss-own-share" autoComplete="off" aria-describedby="loss-own-share-hint" className="pw-input w-full text-base tabular-nums" value={mine.ownShare ?? ""} onChange={(e) => change({ ownShare: e.target.value })} />
                                        <p id="loss-own-share-hint" className="mt-1.5 text-body-sm text-muted-foreground">{copy.fields.ownShareHint}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                </div>

                <section aria-labelledby="loss-result" className={cn(panel, "lg:sticky lg:top-32")}>
                    <h3 id="loss-result" className={heading}>{copy.result.title}</h3>
                    <div role="status" className="mt-4">
                        {result.loss === null ? <p className="text-body text-muted-foreground">{copy.needs[result.needs[0]]}</p> : !answered ? (
                            <>
                                <p className="text-h2 font-semibold leading-tight tracking-tight tabular-nums text-foreground">{money(loss)}</p>
                                <p className="mt-1 text-body-sm text-muted-foreground">{copy.result.cost}</p>
                                <p className="mt-4 text-body text-foreground">{copy.result.onlyCost}</p>
                            </>
                        ) : (
                            <>
                                <p className="text-h2 font-semibold leading-tight tracking-tight tabular-nums text-foreground">{range(own)}</p>
                                {(own.max === 0 || result.left.max === 0) && (
                                    <p className="mt-2 text-body text-foreground">{own.max === 0 ? copy.result.nothing : spare > 0 ? copy.result.savingsLeft.replace("{amount}", money(spare)) : copy.result.savingsEnough}</p>
                                )}
                                {months >= 2 && <p className="mt-2 text-body text-foreground">{copy.result.months.replace("{months}", formatNumber(months, locale))}</p>}
                                <div aria-hidden="true" className="mt-5 flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                                    {[
                                        { key: "paid", value: result.paid.min, className: "bg-primary" },
                                        { key: "savings", value: result.savings, className: "bg-neutral-400 dark:bg-neutral-500" },
                                        { key: "left", value: result.left.max, className: swing > 0 ? "bg-status-warning/60" : "bg-status-warning" },
                                    ].filter((part) => part.value > 0).map((part) => <span key={part.key} className={cn("h-full", part.className)} style={{ width: `${(part.value / loss) * 100}%` }} />)}
                                </div>
                                <dl className="mt-4 divide-y divide-border text-body">
                                    {[
                                        { label: copy.result.cost, value: money(loss), swatch: "" },
                                        { label: copy.result.policies, value: range(result.paid), swatch: "bg-primary" },
                                        ...(result.savingsKnown ? [{ label: copy.result.savings, value: money(result.savings), swatch: "bg-neutral-400 dark:bg-neutral-500" },
                                            { label: copy.result.left, value: range(result.left), swatch: "bg-status-warning" }] : []),
                                    ].map((row) => (
                                        <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
                                            <dt className="flex items-center gap-2 text-muted-foreground">{row.swatch && <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", row.swatch)} />}{row.label}</dt>
                                            <dd className="text-right font-semibold tabular-nums text-foreground">{row.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {undecided && swing > 0 && (
                                    <p className="mt-4 rounded-xl bg-primary-soft p-4 text-body font-semibold text-foreground">
                                        {(undecided === "cover" ? copy.result.coverDecides : copy.result.limitDecides).replace("{amount}", money(swing))}
                                    </p>
                                )}
                                {notes.includes("underinsured") && <p className="mt-4 text-body-sm leading-relaxed text-foreground">{copy.result.underinsured}</p>}
                                {share?.percent && share.percentOf === null && <p className="mt-3 text-body-sm leading-relaxed text-muted-foreground">{copy.result.share}</p>}
                            </>
                        )}
                    </div>
                    <p className="mt-5 border-t border-border pt-4 text-body-sm leading-relaxed text-muted-foreground">{copy.result.basis}</p>
                </section>
            </div>

            {answered && (
                <div className="mt-5 space-y-5">
                    <div className="grid items-start gap-5 lg:grid-cols-2">
                        <section aria-labelledby="loss-ask" className={panel}>
                            <h3 id="loss-ask" className={heading}>{quote ? copy.ask.quoteTitle : copy.ask.title}</h3>
                            <p className="mt-1 text-body text-muted-foreground">{quote ? copy.ask.quoteLead : copy.ask.lead}</p>
                            <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-body leading-relaxed text-foreground marker:font-semibold marker:text-primary">
                                {text.ask.map((question) => <li key={question}>{question}</li>)}
                            </ol>
                            <button type="button" onClick={copyQuestions} className="pw-secondary-button mt-5 max-sm:w-full">
                                {copied === "copied" ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                                {copied === "copied" ? copy.ask.copied : copy.ask.copy}
                            </button>
                            <p role="status" className={copied === "failed" ? "mt-2 text-body-sm text-foreground" : "sr-only"}>{copied ? copy.ask[copied] : ""}</p>
                        </section>

                        <section aria-labelledby="loss-decide" className={panel}>
                            <h3 id="loss-decide" className={heading}>{copy.decide.title}</h3>
                            <p className="mt-1 text-body text-muted-foreground">{copy.decide.lead}</p>
                            <fieldset className="mt-4 space-y-2">
                                <legend className="sr-only">{copy.decide.title}</legend>
                                {options.map((id) => (
                                    <label key={id} className={cn(
                                        "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary",
                                        chosen === id ? "border-primary bg-primary-soft" : "border-border hover:border-primary/40",
                                    )}>
                                        <input type="radio" name="loss-treatment" className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]" checked={chosen === id} onChange={() => setTreatment((now) => ({ ...now, [event]: id }))} />
                                        <span className="min-w-0">
                                            <span className="block text-body font-semibold text-foreground">{copy.choices[id].name} <span className={cn("font-normal", chosen !== id && "text-muted-foreground")}>· {copy.choices[id].lead}</span></span>
                                            <span className="block text-body text-foreground">{text.steps[id]}</span>
                                        </span>
                                    </label>
                                ))}
                            </fieldset>
                            {chosen && (
                                <div className="mt-5 space-y-4">
                                    <Pills label={copy.decide.when} value={days} onChange={setDays} options={[{ value: 7, label: copy.decide.week }, { value: 30, label: copy.decide.month }, { value: 90, label: copy.decide.quarter }]} />
                                    <div>
                                        <button type="button" onClick={download} className="pw-secondary-button max-sm:w-full"><CalendarPlus aria-hidden="true" className="h-4 w-4" />{copy.decide.calendar}</button>
                                        <p className="mt-2 text-body-sm text-muted-foreground">{copy.decide.later}</p>
                                    </div>
                                </div>
                            )}
                        </section>
                    </div>

                    {tested.length > 1 && (
                        <section aria-labelledby="loss-compare" className={panel}>
                            <h3 id="loss-compare" className={heading}>{copy.compare.title}</h3>
                            <p className="mt-1 text-body text-muted-foreground">{copy.compare.lead}</p>
                            <ol className="mt-3 divide-y divide-border">
                                {tested.map((item) => (
                                    <li key={item.event} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                                        <button type="button" aria-current={item.event === event || undefined} onClick={() => open(item.event)} className="inline-flex min-h-11 items-center text-left font-semibold text-foreground underline-offset-4 hover:underline aria-[current]:text-primary">{names[item.event]}</button>
                                        <span className="font-semibold tabular-nums text-foreground">{range(ownPart(item.result))}</span>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    )}

                    <section aria-labelledby="loss-keep" className="rounded-2xl bg-primary-soft p-5 sm:p-8">
                        <h3 id="loss-keep" className="text-h3 font-semibold tracking-tight text-foreground">{copy.keep.title}</h3>
                        <p className="mt-2 max-w-prose text-body-lg leading-relaxed text-foreground">{copy.keep.lead}</p>
                        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                            <Link href={authHref("/auth/signup", locale)} onClick={keep} className="pw-primary-button pw-btn-lg max-sm:w-full">{copy.keep.create}<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
                            <Link href={authHref("/auth/signin", locale)} onClick={keep} className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">{copy.keep.signin}</Link>
                        </div>
                        <p className="mt-4 max-w-prose text-body-sm leading-relaxed text-muted-foreground">{copy.keep.note}</p>
                    </section>
                </div>
            )}
        </div>
    )
}
