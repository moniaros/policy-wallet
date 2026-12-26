"use client"

import { useId, useMemo, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { Gauge } from "lucide-react"
import { toast } from "sonner"
import { removeBusinessPlan, saveBusinessPlan } from "@/app/(protected)/insights/business/actions"
import { EmptyState } from "@/components/ui/EmptyState"
import { ShowMore, useShowMore } from "@/components/ui/ShowMore"
import { useLanguage } from "@/contexts/LanguageContext"
import { SCENARIOS, byKey, headline, runBusinessTest, scenarioKey, type BookLine, type Scenario, type ScenarioType, type Side } from "@/lib/agent/business-test"
import type { SavedPlan } from "@/lib/agent/business-data"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import { branchLabel } from "@/lib/insurance/taxonomy"
import { cn } from "@/lib/utils"

type Scenarios = { [T in ScenarioType]: Extract<Scenario, { type: T }> }

function Steps({ label, value, options, onChange }: { label: string; value: number; options: { value: number; label: string }[]; onChange: (value: number) => void }) {
    const id = useId()
    return (
        <div className="min-w-0">
            <p id={id} className="mb-1 text-caption font-semibold text-foreground">{label}</p>
            <div role="group" aria-labelledby={id} className="pw-segmented">
                {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className="pw-segment min-h-11 tabular-nums">{o.label}</button>)}
            </div>
        </div>
    )
}

export function BusinessTest({ book, excluded, showsCommission, plans, today }: { book: BookLine[]; excluded: number; showsCommission: boolean; plans: SavedPlan[]; /** Athens calendar day, from the server. */ today: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const money = (value: number) => formatCurrency(Math.round(value), language)
    const [insurers, clients, lines] = useMemo(() => [byKey(book, "insurer"), byKey(book, "clientId"), byKey(book, "line")], [book])
    const [type, setType] = useState<ScenarioType>("insurer")
    const [scenarios, setScenarios] = useState<Scenarios>(() => ({
        insurer: { type: "insurer", insurer: insurers[0]?.name ?? "", keep: 0 },
        clients: { type: "clients", count: 5 },
        renewals: { type: "renewals", days: 60, lost: 25 },
        line: { type: "line", line: lines[0]?.id ?? "", keep: 0 },
        commission: { type: "commission", line: "", points: 2 },
    }))
    const detail = useRef<HTMLElement>(null)
    const scenario = scenarios[type]
    const change = (next: Scenario) => setScenarios((all) => ({ ...all, [next.type]: next }))

    const saved = plans.length > 0 && <Plans plans={plans} book={book} showsCommission={showsCommission} today={today} onOpen={(plan) => {
        change(plan.scenario)
        setType(plan.scenario.type)
        detail.current?.scrollIntoView({ block: "start" })
    }} />
    if (book.length === 0) return (
        <div className="space-y-5">
            <EmptyState icon={Gauge} headline={copy.empty} description={copy.emptyLead} cta={{ label: copy.toCustomers, href: "/customers" }} />
            {excluded > 0 && <p className="text-caption text-muted-foreground">{copy.excluded.replace("{count}", String(excluded))}</p>}
            {saved}
        </div>
    )

    const total = book.reduce((sum, l) => sum + l.premium, 0)
    const commission = showsCommission ? book.reduce((sum, l) => sum + l.premium * (l.rate ?? 0), 0) : null
    const percent = (value: number) => formatNumber(value / total, language, { style: "percent", maximumFractionDigits: 0 })
    const leans = [
        { label: copy.largestInsurer, name: insurers[0].name, premium: insurers[0].premium },
        { label: copy.largestClients, name: formatNumber(Math.min(5, clients.length), language), premium: clients.slice(0, 5).reduce((sum, c) => sum + c.premium, 0) },
        { label: copy.largestLine, name: branchLabel(lines[0].id, language), premium: lines[0].premium },
    ]

    return (
        <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border py-4 sm:grid-cols-4">
                {[[copy.premium, money(total)], ...(commission === null ? [] : [[copy.commission, money(commission)]]), [copy.clients, formatNumber(clients.length, language)], [copy.policies, formatNumber(book.length, language)]].map(([label, value]) => (
                    <div key={label}><dt className="text-caption text-muted-foreground">{label}</dt><dd className="text-lg font-semibold tabular-nums">{value}</dd></div>
                ))}
            </dl>

            <section aria-labelledby="business-leans" className="space-y-3">
                <div>
                    <h2 id="business-leans" className="text-body-lg font-semibold">{copy.concentration}</h2>
                    <p className="mt-0.5 text-caption text-muted-foreground">{copy.concentrationLead}</p>
                </div>
                <ul className="grid gap-3 sm:grid-cols-3">{leans.map((lean) => (
                    <li key={lean.label} className="pw-subcard p-4">
                        <p className="text-caption text-muted-foreground">{lean.label}</p>
                        {lean.label !== copy.largestClients && <p className="mt-0.5 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{lean.name}</p>}
                        <p className={cn("tabular-nums text-foreground", lean.label === copy.largestClients ? "mt-0.5 text-sm font-semibold" : "text-caption")}>{copy.shareOf.replace("{share}", percent(lean.premium))}</p>
                        <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><span className="block h-full rounded-full bg-primary" style={{ width: `${(lean.premium / total) * 100}%` }} /></span>
                    </li>
                ))}</ul>
            </section>

            <section ref={detail} aria-labelledby="business-scenarios" className="scroll-mt-24 space-y-3">
                <h2 id="business-scenarios" className="text-body-lg font-semibold">{copy.scenario}</h2>
                <div role="group" aria-labelledby="business-scenarios" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {SCENARIOS.map((id) => {
                        const result = runBusinessTest(book, scenarios[id])
                        const { of, loss } = headline(result)
                        const locked = id === "commission" && !showsCommission
                        return (
                            <button key={id} type="button" aria-pressed={type === id} onClick={() => setType(id)} className={cn("pw-subcard flex min-h-11 flex-col items-start p-3.5 text-left", type === id && "outline outline-2 outline-primary")}>
                                <span className="text-sm font-semibold text-foreground">{copy.scenarios[id].name}</span>
                                <span className="mt-0.5 text-caption text-muted-foreground">{copy.scenarios[id].lead}</span>
                                {!locked && <span className="mt-auto pt-2 text-caption tabular-nums text-foreground">{of === "commission" ? copy.commission : copy.premium}: −{money(loss)}</span>}
                            </button>
                        )
                    })}
                </div>
            </section>

            <ScenarioPanel key={type} {...{ book, scenario, change, insurers, lines, showsCommission }} plan={plans.find((p) => scenarioKey(p.scenario) === scenarioKey(scenario))} />
            {saved}
            <div className="max-w-prose space-y-1 text-caption leading-relaxed text-muted-foreground">
                {!showsCommission && <p>{copy.commissionPlan} <Link href="/agent/pricing" className="inline-flex min-h-6 items-center font-semibold text-primary underline underline-offset-4 dark:text-mint">{copy.seePlans}</Link></p>}
                {excluded > 0 && <p>{copy.excluded.replace("{count}", String(excluded))}</p>}
                <p>{showsCommission ? copy.basis : copy.basisPremium}</p>
            </div>
        </div>
    )
}

/** Before, and what is left: one bar, both amounts in words. */
function Outcome({ label, side }: { label: string; side: Side }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const money = (value: number) => formatCurrency(Math.round(value), language)
    const stays = side.before - side.lost
    return (
        <div>
            <p className="text-sm font-semibold text-foreground">{label}</p>
            <span aria-hidden="true" className="mt-2 flex h-3 overflow-hidden rounded-full bg-status-danger-tint"><span className="block h-full bg-primary" style={{ width: `${side.before ? (stays / side.before) * 100 : 0}%` }} /></span>
            <dl className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-2 sm:justify-start sm:gap-x-12">
                <div><dt className="text-caption text-muted-foreground">{copy.leaves}</dt><dd className="font-semibold tabular-nums sm:text-lg">{money(side.lost)}</dd></div>
                <div><dt className="text-caption text-muted-foreground">{copy.stays}</dt><dd className="font-semibold tabular-nums sm:text-lg">{money(stays)}</dd></div>
                <div><dt className="text-caption text-muted-foreground">{copy.today}</dt><dd className="tabular-nums sm:text-lg">{money(side.before)}</dd></div>
            </dl>
        </div>
    )
}

function ScenarioPanel({ book, scenario, change, insurers, lines, showsCommission, plan }: {
    book: BookLine[]; scenario: Scenario; change: (next: Scenario) => void; insurers: { name: string }[]; lines: { id: string }[]; showsCommission: boolean; plan?: SavedPlan
}) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const result = runBusinessTest(book, scenario)
    const { visible, more } = useShowMore(result.affected, 5, scenarioKey(scenario))
    const percents = (values: number[]) => values.map((value) => ({ value, label: `${value}%` }))
    const numbers = (values: number[]) => values.map((value) => ({ value, label: String(value) }))
    const pickLine = (value: string, onChange: (line: string) => void, all: boolean) => (
        <label className="text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.line}</span>
            <select className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
                {all && <option value="">{copy.allLines}</option>}
                {lines.map((l) => <option key={l.id} value={l.id}>{branchLabel(l.id, language)}</option>)}
            </select>
        </label>
    )
    const locked = scenario.type === "commission" && !showsCommission
    return (
        <section aria-label={copy.scenarios[scenario.type].name} className="pw-card pw-pad space-y-5">
            <h3 className="text-body-lg font-semibold">{copy.scenarios[scenario.type].name}</h3>
            {locked ? <p className="text-sm text-muted-foreground">{copy.commissionNeedsPlan} <Link href="/agent/pricing" className="inline-flex min-h-6 items-center font-semibold text-primary underline underline-offset-4 dark:text-mint">{copy.seePlans}</Link></p> : <>
                <div className="grid items-start gap-4 sm:grid-cols-2">
                    {scenario.type === "insurer" && <>
                        <label className="text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.insurer}</span>
                            <select className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" value={scenario.insurer} onChange={(e) => change({ ...scenario, insurer: e.target.value })}>
                                {/* A saved plan may name an insurer the book no longer holds. */}
                                {!insurers.some((i) => i.name === scenario.insurer) && <option>{scenario.insurer}</option>}
                                {insurers.map((i) => <option key={i.name}>{i.name}</option>)}
                            </select>
                        </label>
                        <Steps label={copy.keep} value={scenario.keep} options={percents([0, 25, 50, 75])} onChange={(keep) => change({ ...scenario, keep })} />
                    </>}
                    {scenario.type === "clients" && <Steps label={copy.count} value={scenario.count} options={numbers([1, 3, 5, 10])} onChange={(count) => change({ ...scenario, count })} />}
                    {scenario.type === "renewals" && <>
                        <Steps label={copy.period} value={scenario.days} options={[30, 60, 90].map((value) => ({ value, label: copy.days.replace("{count}", String(value)) }))} onChange={(days) => change({ ...scenario, days: days as 30 | 60 | 90 })} />
                        <Steps label={copy.lost} value={scenario.lost} options={percents([10, 25, 50, 100])} onChange={(lost) => change({ ...scenario, lost })} />
                    </>}
                    {scenario.type === "line" && <>
                        {pickLine(scenario.line, (line) => change({ ...scenario, line }), false)}
                        <Steps label={copy.keep} value={scenario.keep} options={percents([0, 25, 50, 75])} onChange={(keep) => change({ ...scenario, keep })} />
                    </>}
                    {scenario.type === "commission" && <>
                        {pickLine(scenario.line, (line) => change({ ...scenario, line }), true)}
                        <Steps label={copy.points} value={scenario.points} options={numbers([1, 2, 3, 5])} onChange={(points) => change({ ...scenario, points })} />
                    </>}
                </div>
                <div role="status" className="space-y-5">
                    {result.policies === 0 ? <p className="text-sm text-muted-foreground">{copy.nobody}</p> : <>
                        {result.commission && <Outcome label={copy.commission} side={result.commission} />}
                        {scenario.type !== "commission" && <Outcome label={copy.premium} side={result.premium} />}
                    </>}
                </div>
                {result.affected.length > 0 && <div>
                    <h4 className="text-sm font-semibold">{copy.affected}</h4>
                    <p className="text-caption tabular-nums text-muted-foreground">{copy.affectedCount.replace("{clients}", String(result.affected.length)).replace("{policies}", String(result.policies))}</p>
                    <ul className="mt-1 divide-y divide-border">{visible.map((c) => (
                        <li key={c.clientId} className="flex items-center justify-between gap-4 py-2 text-sm">
                            <Link href={`/customers/${c.clientId}`} className="inline-flex min-h-6 min-w-0 items-center hover:underline [overflow-wrap:anywhere]">{c.client}</Link>
                            <span className="shrink-0 tabular-nums text-muted-foreground">{formatCurrency(Math.round(c.premium), language)}</span>
                        </li>
                    ))}</ul>
                    <ShowMore {...more} className="pt-2" />
                </div>}
                <PlanForm key={scenarioKey(scenario)} scenario={scenario} result={headline(result)} plan={plan} />
            </>}
        </section>
    )
}

function useSave() {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const [busy, start] = useTransition()
    const run = (work: () => Promise<{ success: boolean }>, done: string = copy.saved) => start(async () => {
        const result = await work().catch(() => ({ success: false }))
        if (result.success) toast.success(done); else toast.error(copy.failed)
    })
    return { busy, run }
}

function PlanForm({ scenario, result, plan }: { scenario: Scenario; result: ReturnType<typeof headline>; plan?: SavedPlan }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const id = useId()
    const [note, setNote] = useState(plan?.note ?? "")
    const [due, setDue] = useState(plan?.due ?? "")
    const { busy, run } = useSave()
    return (
        <form className="space-y-3 border-t border-border pt-4" onSubmit={(event) => {
            event.preventDefault()
            if (note.trim()) run(() => saveBusinessPlan({ scenario, note, due: due || undefined, done: false, ...result }))
        }}>
            <div>
                <h4 className="text-sm font-semibold">{copy.plan}</h4>
                <p className="text-caption text-muted-foreground">{copy.planLead}</p>
            </div>
            <label className="block text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.note}</span>
                <textarea className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" rows={3} maxLength={1000} required placeholder={copy.noteHelp} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 max-sm:w-full">
                    <label htmlFor={`${id}-due`} className="mb-1 block text-caption font-semibold text-foreground">{copy.due}</label>
                    <input id={`${id}-due`} type="date" className="pw-input pw-input-sm w-full text-base sm:text-sm" value={due} onChange={(e) => setDue(e.target.value)} />
                </div>
                <button type="submit" className="pw-primary-button max-sm:w-full" disabled={busy || !note.trim()} aria-busy={busy}>{busy ? copy.saving : copy.save}</button>
            </div>
        </form>
    )
}

function Plans({ plans, book, showsCommission, today, onOpen }: { plans: SavedPlan[]; book: BookLine[]; showsCommission: boolean; today: string; onOpen: (plan: SavedPlan) => void }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].business
    const { busy, run } = useSave()
    const money = (value: number) => formatCurrency(value, language)
    const subject = ({ scenario: s }: SavedPlan) => [copy.scenarios[s.type].name, s.type === "insurer" ? s.insurer : s.type === "line" || (s.type === "commission" && s.line) ? branchLabel(s.line, language) : null].filter(Boolean).join(": ")
    return (
        <section id="plans" aria-labelledby="business-plans" className="scroll-mt-24 space-y-3">
            <div>
                <h2 id="business-plans" className="text-body-lg font-semibold">{copy.plans}</h2>
                <p className="mt-0.5 text-caption text-muted-foreground">{copy.plansLead}</p>
            </div>
            <ul className="space-y-3">{plans.map((plan) => {
                const now = headline(runBusinessTest(book, plan.scenario))
                const name = subject(plan)
                // A commission figure stays with the plan that shows commission.
                const figures = plan.of === "commission" && !showsCommission ? null : [copy.then.replace("{amount}", money(plan.loss)), now.of === plan.of && now.loss !== plan.loss ? copy.now.replace("{amount}", money(now.loss)) : null].filter(Boolean).join(" · ")
                const { id: _id, ...rest } = plan
                return (
                    <li key={plan.id} className="pw-card space-y-3 p-4 sm:px-5">
                        <div>
                            <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{name}</h3>
                            {figures && <p className="text-caption tabular-nums text-muted-foreground">{figures}</p>}
                            <p className="mt-2 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{plan.note}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
                                {plan.done ? copy.doneState : <>
                                    {plan.due && plan.due < today && <span className="inline-flex rounded-full bg-status-warning-tint px-2.5 py-0.5 font-semibold text-status-warning">{copy.overdue}</span>}
                                    {plan.due && copy.dueOn.replace("{date}", formatDate(plan.due, language))}
                                </>}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {book.length > 0 && <button type="button" className="pw-soft-button" onClick={() => onOpen(plan)} aria-label={`${copy.openPlan}: ${name}`}>{copy.openPlan}</button>}
                            <button type="button" className="pw-soft-button" disabled={busy} onClick={() => run(() => saveBusinessPlan({ ...rest, done: !plan.done }))} aria-label={`${plan.done ? copy.reopen : copy.done}: ${name}`}>{plan.done ? copy.reopen : copy.done}</button>
                            <button type="button" className="pw-soft-button" disabled={busy} onClick={() => run(() => removeBusinessPlan(plan.id), copy.removed)} aria-label={`${copy.remove}: ${name}`}>{copy.remove}</button>
                        </div>
                    </li>
                )
            })}</ul>
        </section>
    )
}
