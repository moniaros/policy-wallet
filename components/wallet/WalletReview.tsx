"use client"

import { translator } from "@/lib/i18n/review"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, CalendarDays, ChevronDown, Layers, ShieldCheck, X } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { AiDisclaimer } from "@/components/ui/AiDisclaimer"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { walletReviewCopy } from "@/lib/i18n/wallet-review"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import type { PortfolioReview } from "@/lib/wallet/portfolio-review"
import { saveCalendar } from "@/lib/wallet/save-calendar"
import { coverageNameKey, monthlyReviewFile, premiumChange, reminderFile, suggestedTime, type ReminderKind } from "@/lib/wallet/review-tools"

type Row = PortfolioReview["rows"][number]
const action = "inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline underline-offset-4"
const item = "min-w-0 border-t border-border py-3 first:border-0"
const field = "min-h-11 min-w-0 max-w-full rounded-lg border border-border bg-background px-3 text-base text-foreground"
const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ς", "σ")

function History({ row }: { row: Row }) {
    const { language } = useLanguage()
    const c = walletReviewCopy[language]
    const terms = reviewCopy[language]
    const history = row.history
    if (!history || history.entries.length < 2) return <p className="mt-2 text-caption text-muted-foreground">
        {history?.incomplete ? c.checkBasis : c.noHistory}
    </p>
    const { entries, change } = history
    const latest = entries[0]
    return <div className="my-3 scroll-mt-24 rounded-xl border border-border p-3" data-testid="premium-history">
        <h4 className="font-semibold">{c.history}</h4>
        {change ? <div className="mt-2 rounded-lg bg-primary-soft p-3 dark:bg-primary/10">
            <p>{latest.notice ? c.offerChange : c.change}</p>
            <p className="text-base font-semibold tabular-nums">{change.amount === 0 ? c.equal : <>
                {change.amount > 0 ? "+" : ""}{formatCurrency(change.amount, language, { currency: latest.currency, decimals: 2 })}
                {" "}({formatNumber(change.percent, language, { style: "percent", maximumFractionDigits: 1 })})
            </>}</p>
            {change.amount > 0 && <p className="mt-1 text-caption">{c.checkTerms}</p>}
        </div> : <p className="mt-2 text-muted-foreground">{c.checkBasis}</p>}
        <ol className="divide-y divide-border">{entries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <a className="grid min-h-11 content-center underline underline-offset-4" target="_blank" rel="noopener noreferrer"
                href={`/api/v1/policies/${encodeURIComponent(row.id)}/documents/${encodeURIComponent(entry.id)}`}>
                {entry.notice ? terms.notice : c.source}
                <span className="text-caption">{formatDate(entry.date, language)} – {formatDate(entry.end, language)}</span>
            </a>
            <span className="tabular-nums"><strong>{formatCurrency(entry.amount, language, { currency: entry.currency, decimals: 2 })}</strong>
                {entry.frequency && <span className="block text-caption text-muted-foreground">{terms[entry.frequency]}</span>}
            </span>
        </li>)}</ol>
    </div>
}

function Cost({ row, input, setInput }: { row: Row; input: string; setInput: (value: string) => void }) {
    const { language } = useLanguage()
    const c = walletReviewCopy[language]
    const price = (value: number) => formatCurrency(value, language, { currency: row.currency, decimals: 2 })
    if (!row.premium) return <div>
        <p>{c.unavailable}</p>
        <Link prefetch={false} className={action} href={`/wallet/${row.id}/edit?returnTo=%2Fwallet%23monthly-review#premiumAmount`}>
            {c.editPremium}<ArrowUpRight aria-hidden className="size-4" />
        </Link>
    </div>
    const change = premiumChange(row.premium, input)
    const form = <div>
        <p>{c.premium} · <strong className="tabular-nums">{price(row.premium)}</strong></p>
        <label className="my-2 flex flex-wrap items-center gap-2">
            {c.previous} ({row.currency})
            <input className={field + " w-32"} inputMode="decimal" autoComplete="off" value={input}
                onChange={event => setInput(event.target.value)} aria-invalid={!!input && !change} />
        </label>
        <output className="font-semibold" aria-live="polite">
            {input && (!change ? c.invalid : change.difference === 0 ? c.equal :
                <>{change.difference > 0 ? c.higher : c.lower} · {price(Math.abs(change.difference))} ({formatNumber(change.percent, language, { style: "percent", maximumFractionDigits: 1 })})</>)}
        </output>
    </div>
    if (!row.history?.change) return form
    return <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">{c.manual}</summary>{form}</details>
}

function MonthlyReminder() {
    const { language } = useLanguage()
    const c = walletReviewCopy[language]
    const [failed, setFailed] = useState(false)
    return <details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary dark:text-mint">{c.calendarMonthly}</summary>
        <p>{c.monthlySchedule}</p>
        <p className="mt-1 text-caption text-muted-foreground">{c.privacy}</p>
        <button type="button" className="pw-soft-button mt-3 min-h-11" onClick={() => {
            try {
                saveCalendar(monthlyReviewFile(language), "policywallet-monthly.ics")
                setFailed(false)
            } catch {
                setFailed(true)
            }
        }}>{c.download}</button>
        {failed && <p role="alert">{c.failedReminder}</p>}
    </details>
}

export function PolicyCalendar({ today, end, kind }: { today: string; end: string; kind: ReminderKind }) {
    const benefit = kind === "benefit"
    const { language } = useLanguage()
    const c = walletReviewCopy[language]
    const [date, setDate] = useState(() => {
        const suggested = new Date(Date.parse(benefit ? today : end) + (benefit ? 7 : -30) * 86400000).toISOString().slice(0, 10)
        if (suggested > end) return end
        if (suggested <= today && today < end) return new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
        return suggested < today ? today : suggested
    })
    const [time, setTime] = useState(() => suggestedTime(date))
    const [error, setError] = useState<"invalidReminder" | "failedReminder" | null>(null)
    function download() {
        try {
            if (date < today) throw new RangeError()
            const file = reminderFile(date, language, new Date(), kind, end, time)
            saveCalendar(file, "policywallet-" + kind + "-" + date + ".ics")
            setError(null)
        } catch (reason) {
            setError(reason instanceof RangeError ? "invalidReminder" : "failedReminder")
        }
    }
    return <details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary">{c.calendar}
            <span className="sr-only"> · {c[kind]} · {formatDate(end, language)}</span>
        </summary>
        <div className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 gap-1">{c.reminder}
                <input className={field} type="date" min={today} max={end} value={date} onChange={e => {
                    setDate(e.target.value)
                    setTime(suggestedTime(e.target.value))
                    setError(null)
                }} />
            </label>
            <label className="grid min-w-0 gap-1">{c.time}
                <input className={field} type="time" value={time} onChange={e => {
                    setTime(e.target.value)
                    setError(null)
                }} />
            </label>
            <button type="button" className="pw-soft-button min-h-11" onClick={download}>{c.download}</button>
        </div>
        {error && <p role="alert" className="mt-2 text-destructive">{c[error]}</p>}
        <p className="mt-2 text-muted-foreground">{c.privacy}</p>
    </details>
}

export function WalletReview({ review, compare, onFirstReview }: {
    review: PortfolioReview
    compare?: (ids: string[]) => void
    onFirstReview?: () => Promise<void>
}) {
    const { language, t } = useLanguage()
    const c = walletReviewCopy[language]
    const statusLabels = {
        included: t.coverageDetails.coverageStatusIncluded,
        excluded: t.coverageDetails.coverageStatusExcluded,
        notTaken: t.coverageDetails.coverageStatusOptionalNotTaken,
        unknown: c.unknown,
    }
    const { rows, pairs, dates, today } = review
    const [open, setOpen] = useState<"cover" | "cost" | "dates" | null>(null)
    const [query, setQuery] = useState("")
    // Comparisons survive switching panels, but never leave this page.
    const [previous, setPrevious] = useState<Record<string, string>>({})
    const [dismissed, setDismissed] = useState(false)
    const panel = useId()
    const comparisonSeen = useRef(false)
    // Count one visible result per visit. Never send inputs, amounts or policy identifiers.
    useEffect(() => {
        if (open !== "cost" || comparisonSeen.current) return
        const automatic = rows.some(row => row.history?.change)
        if (!automatic && !rows.some(row => row.premium && premiumChange(row.premium, previous[row.id] ?? ""))) return
        const timer = window.setTimeout(() => {
            comparisonSeen.current = true
            void import("@/app/(protected)/review/actions").then(m => m.interaction("comparison")).catch(() => {})
        }, automatic ? 0 : 500)
        return () => window.clearTimeout(timer)
    }, [open, previous, rows])
    // Never block the wallet on a preference write. If it fails, only the
    // short hint can return on a later visit.
    function dismissHint() {
        if (!onFirstReview || dismissed) return
        setDismissed(true)
        void onFirstReview().catch(() => {})
    }
    if (!rows.length) return null
    const single = rows.length === 1
    const hasTerms = rows.some(row => row.covers.length || row.exclusions.length)
    const next = dates[0]
    const benefits = rows.filter(r => r.checkup || r.perks.length)
    const hasHistory = rows.some(row => (row.history?.entries.length ?? 0) > 1)
    const options = [
        { key: "cover", icon: ShieldCheck, hint: c.search },
        { key: "cost", icon: Layers, hint: pairs.length ? c.overlap + " · " + pairs.length : hasHistory ? c.history : single ? (rows[0].premium ? c.singleHint : c.unavailable) : c.previous },
        { key: "dates", icon: CalendarDays, hint: rows.some(row => row.checkup) ? c.checkup : c.calendar },
    ] as const
    const needle = normalize(query.trim())
    const matches = (value: string) => normalize(value).includes(needle)
    const results = rows.map(row => ({
        ...row, covers: row.covers.filter(v => matches(v.name + " " + v.explanation)),
        exclusions: row.exclusions.filter(matches),
    })).filter(r => !needle || r.covers.length || r.exclusions.length)
    return <section id="monthly-review" className="scroll-mt-24 text-sm" aria-label={c.heading}>
        <div className="pw-card overflow-hidden [overflow-wrap:anywhere]">
            <div className="border-b border-border px-4 pb-1 pt-4 sm:px-5">
                <h2 className="text-body-lg font-semibold tracking-tight">{c.monthly}</h2>
                {next && <Link className="mt-1 block min-h-11 rounded-lg py-1 hover:underline" href={`/wallet/${rows[next.index].id}?section=dates#dates`}>
                    <span className="block font-medium">{c[next.kind]} · <time dateTime={next.date}>{formatDate(next.date, language)}</time></span>
                    <span className="block text-caption">{rows[next.index].label}</span>
                    {rows[next.index].premium != null && <span className="block text-caption">
                        {c.premium} · {formatCurrency(rows[next.index].premium, language, { currency: rows[next.index].currency, decimals: 2 })}
                    </span>}
                </Link>}
                {onFirstReview && !dismissed && (
                    <div className="mt-1 flex items-start gap-1">
                        <p className="flex-1 py-1">{hasTerms ? c.firstCover : c.firstDates}</p>
                        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted" aria-label={t.common.close} onClick={dismissHint}>
                            <X aria-hidden className="size-4" />
                        </button>
                    </div>
                )}
                <MonthlyReminder />
                <Link prefetch={false} href="/wallet/year" className={action}>{decisionCopy[language].entry.year}<CalendarDays size={16} aria-hidden /></Link>
                <Link prefetch={false} href="/review" className={action}>{translator(language)("title")}<ArrowUpRight size={16} aria-hidden /></Link>
            </div>
            <div className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {options.map(({ key, icon: Icon, hint }) => <button key={key} type="button" aria-expanded={open === key}
                    aria-controls={panel} onClick={() => {
                        if (key==="cost" && open!==key && pairs.length) void import("@/app/(protected)/review/actions").then(m=>m.interaction("overlap")).catch(()=>{})
                        setOpen(open === key ? null : key)
                        dismissHint()
                    }}
                    className="flex min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 aria-expanded:bg-primary/10">
                    <Icon aria-hidden className="size-5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{key === "cost" && single ? c.singleCost : c[key]}</span>
                        {hint && <span className="block text-caption text-muted-foreground">{hint}</span>}
                    </span>
                    <ChevronDown aria-hidden className={open === key ? "size-4 rotate-180" : "size-4"} />
                </button>)}
            </div>
            <div id={panel} hidden={!open} className="border-t border-border p-4 sm:p-5">
                <p className="mb-3 text-muted-foreground">{c.scope}</p>
                {open === "cover" && <>
                    <input type="search" className={field + " mb-3 w-full"} placeholder={c.search} aria-label={c.search} value={query} onChange={e => setQuery(e.target.value)} />
                    {!results.length && <p role="status">{c.noResults}</p>}
                    {results.map(row => <article key={row.id} className={item}>
                        <h3 className="mb-2 font-semibold">{row.label}</h3>
                        {!row.covers.length && !row.exclusions.length && <p>{row.hasDocument ? c.missing : c.noDocument}</p>}
                        {row.covers.map((v, i) => <details key={i} className="border-b border-border">
                            <summary className="min-h-11 cursor-pointer py-3">{v.name} · <span className={v.status === "included" ? "text-primary" : "text-muted-foreground"}>{statusLabels[v.status]}</span></summary>
                            {v.explanation && <p className="mb-2">{v.explanation}</p>}
                            {v.limit && <p>{c.limit} · {v.limit}</p>}
                            {v.deductible && <p>{c.deductible} · {v.deductible}</p>}
                            {!v.explanation && !v.limit && !v.deductible && <p className="pb-2">{c.unknown}</p>}
                        </details>)}
                        {row.exclusions.map((text, i) => <p key={i} className="mt-2">{t.coverageDetails.coverageStatusExcluded} · {text}</p>)}
                        <Link className={action} href={`/wallet/${row.id}?section=coverage#coverage`}>{c.terms}<ArrowUpRight aria-hidden className="size-4" /></Link>
                    </article>)}
                </>}
                <div hidden={open !== "cost"}>
                    {!single && !pairs.length && <p>{c.none}</p>}
                    {pairs.map(({ left, right, shared }) => <div key={left + "-" + right} className="mb-3 rounded-xl bg-muted/50 p-3">
                        {!shared.length && <h3 className="font-semibold">{rows[left].label} + {rows[right].label}</h3>}
                        {!shared.length && <p className="mt-1">{c.same}</p>}
                        {shared.map(name => <div key={name} className="mt-2">
                            <p>{c.match} · <strong>{name}</strong></p>
                            {[left, right].map(index => {
                                const row = rows[index]
                                const terms = row.covers.filter(v => v.status === "included" && coverageNameKey(v.name) === coverageNameKey(name))
                                return <div key={row.id} className="mt-2 border-l-2 border-primary/30 pl-3">
                                    <strong>{row.label}</strong>
                                    {terms.map((v, i) => <p key={i}>
                                        {v.limit && <span>{c.limit} · {v.limit}</span>}
                                        {v.deductible && <span className="block">{c.deductible} · {v.deductible}</span>}
                                        {!v.limit && !v.deductible && c.unknown}
                                    </p>)}
                                </div>
                            })}
                        </div>)}
                        {compare && <button type="button" className={action} onClick={() => compare([rows[left].id, rows[right].id])}>{c.compare}</button>}
                    </div>)}
                    {!!pairs.length && <p className="mb-3">{c.caution}</p>}
                    <Link prefetch={false} href="/review?view=cost" className={action}>{translator(language)("negotiation")}</Link>
                    {rows.some(row => row.premium) && <p className="mb-2 text-muted-foreground">{c.help}</p>}
                    {rows.map(row => <article key={row.id} className={item}>
                        <h3 className="mb-1 font-semibold">{row.label}</h3>
                        <History row={row} />
                        <Cost row={row} input={previous[row.id] ?? ""} setInput={value => setPrevious(values => ({ ...values, [row.id]: value }))} />
                    </article>)}
                    {single && <p className="mt-2 text-caption text-muted-foreground">{c.needTwo}</p>}
                </div>
                {open === "dates" && <>
                    {review.tracker && <Link className={action} href="/wellness#benefit-tracker">{c.tracker}<ArrowUpRight aria-hidden className="size-4" /></Link>}
                    <h3 className="font-semibold">{c.benefits}</h3>
                    {!benefits.length && <p className="my-2">{c.noPerks}</p>}
                    {benefits.map(row => <article key={row.id} className={item}>
                        <h4 className="font-semibold">{row.label}</h4>
                        {row.checkup && <><p>{c.checkup} · {row.checkup === "confirmed_by_document" ? c.confirmed : c.confirm}</p>
                            <Link className={action} href={`/wellness#checkup-${row.id}`}>{c.wellness}</Link></>}
                        {row.perks.map((perk, i) => <div key={i} className="mt-2">
                            <strong>{perk.name}</strong>{perk.limit && <> · {perk.limit}</>}
                            <p>{perk.description}</p>
                        </div>)}
                        <PolicyCalendar today={today} end={row.end} kind="benefit" />
                    </article>)}
                    {dates.map(({ index, kind, date }) => <article key={rows[index].id + kind + date} className={item}>
                        <h4 className="font-semibold"><time dateTime={date}>{formatDate(date, language)}</time> · {c[kind]}</h4>
                        <Link className={action} href={`/wallet/${rows[index].id}?section=dates#dates`}>{rows[index].label}</Link>
                        <PolicyCalendar today={today} end={date} kind={kind} />
                    </article>)}
                    <Link className={action} href="/account/notifications">{c.preferences}</Link>
                </>}
                <AiDisclaimer />
            </div>
        </div>
        {compare && <button type="button" className={action} onClick={() => compare([])}>{t.wallet.comparePolicies}</button>}
    </section>
}
