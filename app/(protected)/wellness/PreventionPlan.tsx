"use client"

import { useState } from "react"
import { ArrowUpRight, CalendarDays, CheckCircle2 } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatDate } from "@/lib/i18n/format"
import type { preventionPlan } from "@/lib/prevention/plan"

type View = ReturnType<typeof preventionPlan>
type Filter = "all" | View["benefits"][number]["status"]

export function PreventionPlan({ plan, benefits }: View) {
    const { language, t } = useLanguage()
    const c = t.prevention
    const [filter, setFilter] = useState<Filter>("all")
    const [expanded, setExpanded] = useState(false)
    const rows = benefits.filter(row => filter === "all" || row.status === filter)
    const first = plan[0]
    const title = (r: View["plan"][number]) => r.item.title[language] || r.item.title.en || r.item.title.el || c.benefit
    return <>
        {first && <section className="overflow-hidden rounded-2xl bg-primary text-primary-foreground" aria-labelledby="next-step-heading">
            <div className="px-5 py-5 sm:px-7">
                <h2 id="next-step-heading" className="text-title font-semibold">{c.planHeading}</h2>
                <p className="mt-1 text-sm opacity-90">{c.planHint}</p>
                <ul className="mt-4 divide-y divide-current/20">
                    {(expanded ? plan : plan.slice(0, 3)).map((row, i) => <li key={row.item.id}>
                        <a className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 text-sm hover:underline" href={"#" + row.item.id}
                            aria-label={i === 0 ? c.viewStep : undefined} aria-describedby={"plan-" + row.item.id}>
                            <span id={"plan-" + row.item.id} className="min-w-0 flex-[1_1_10rem] [overflow-wrap:anywhere]">
                                <span className="block font-semibold">{title(row)}</span>
                                <span className="block text-caption opacity-90">{row.policy.label}</span>
                                <span className="mt-1 inline-flex items-center gap-1 text-caption">
                                    {row.date && <CalendarDays aria-hidden size={14} />}
                                    {row.reviewOnly ? c.clarify : row.item.origin === "condition" ? row.item.state === "documented" ? c.condition : c.unconfirmedTerm :
                                        row.item.kind === "benefit" ? c[row.item.state] : c.suggested}
                                </span>
                                <span className="block text-caption">
                                    {row.date ? (row.dateType === "duty" ? c.dueOn : row.dateType === "reminder" ? c.reminderDue : c.appointment) + " · " + formatDate(row.date, language)
                                        : row.item.kind === "benefit" && row.deadline ? (row.boundary === "period" ? c.deadline : c.policyEnds) + " · " + formatDate(row.deadline, language) :
                                        row.item.origin === "condition" ? c.noDue : c.chooseDate}
                                </span>
                                {row.step?.status === "planned" && <span className="block text-caption">{c.reason.planned}</span>}
                            </span>
                            {i === 0 ? <span className="shrink-0 rounded-xl bg-background px-3 py-2 text-center font-semibold text-foreground">{c.viewStep}</span> :
                                <ArrowUpRight aria-hidden size={18} className="shrink-0" />}
                        </a>
                    </li>)}
                </ul>
                {plan.length > 3 && <button className="min-h-11 text-sm font-semibold underline" aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}>{expanded ? c.showLess : c.showPlan + " (" + plan.length + ")"}</button>}
            </div>
        </section>}
        <section id="benefit-tracker" aria-labelledby="benefit-tracker-title" className="pw-card pw-pad min-w-0 scroll-mt-24 lg:row-span-2">
            <h2 id="benefit-tracker-title" className="text-title font-semibold">{c.tracker}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{benefits.length ? c.logHint : c.none}</p>
            {!!benefits.length && <>
                <div className="my-4 grid grid-cols-2 gap-2" role="group" aria-label={c.tracker}>
                    {(["all","unused","unknown","used"] as const).map(key => <button key={key} type="button" aria-pressed={key === filter}
                        onClick={() => setFilter(key)} className="min-h-11 rounded-xl border border-border p-3 text-start text-caption font-medium [overflow-wrap:anywhere] aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary dark:aria-pressed:text-mint">
                        <span className="block text-xl font-semibold tabular-nums">{key === "all" ? benefits.length : benefits.filter(r => r.status === key).length}</span>{" "}
                        {c.usageFilters[key]}
                    </button>)}
                </div>
                {!rows.length && <p role="status" className="text-sm">{c.noMatches}</p>}
                <ul className="divide-y divide-border">{rows.map(row => <li key={row.item.id}>
                    <a href={"#" + row.item.id} className="flex min-h-11 items-center justify-between gap-3 py-3 text-sm hover:underline">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                            <strong className="block">{title(row)}</strong>
                            <span className="block text-caption text-muted-foreground">{row.policy.label}</span>
                            <span className="mt-1 flex items-center gap-1 text-caption">
                                {row.status === "used" && <CheckCircle2 className="shrink-0 text-primary" aria-hidden size={15}/>}
                                {row.completed ? c.recordedCheckup : row.stale ? c.usageReview : row.status === "unknown" ? c.noLog : c.useValues[row.status === "unused" ? "not_used" : "used"]}
                                {row.usedOn && " · " + formatDate(row.usedOn, language)}
                            </span>
                            {row.deadline && row.status !== "used" && <span className="block text-caption">{row.boundary === "period" ? c.deadline : c.policyEnds} · {formatDate(row.deadline, language)}</span>}
                            {row.reminder && <span className="block text-caption">{c.reminderDue} · {formatDate(row.reminder, language)}</span>}
                            {row.item.state !== "documented" && <span className="block text-caption text-muted-foreground">{c[row.item.state]}</span>}
                        </span>
                        <ArrowUpRight size={18} aria-hidden className="shrink-0 text-primary"/>
                    </a>
                </li>)}</ul>
            </>}
        </section>
    </>
}
