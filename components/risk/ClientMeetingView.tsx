"use client"

import { useId, useState, useTransition, type ReactNode } from "react"
import Link from "next/link"
import { Printer } from "lucide-react"
import { toast } from "sonner"
import { removeClientMeeting, saveClientMeeting } from "@/app/(protected)/customers/[id]/risk/meeting-actions"
import { SeverityCaveat } from "@/components/gaps/SeverityCaveat"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { useLanguage } from "@/contexts/LanguageContext"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { formatDate } from "@/lib/i18n/format"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { agendaEmpty, type MeetingAgenda } from "@/lib/risk/meeting"
import type { ClientTask, SavedMeeting } from "@/lib/risk/meeting-data"
import { useRange } from "./LossTest"
import { PrintSheet } from "./PrintSheet"
import { useSeverityLabel } from "./RiskPlan"

const warn = "inline-flex items-center rounded-full bg-status-warning-tint px-2.5 py-0.5 text-caption font-semibold text-status-warning"

export function ClientMeetingView({ agenda, meetings, tasks, customerId, name, today }: { agenda: MeetingAgenda; meetings: SavedMeeting[]; tasks: ClientTask[]; customerId: string; name: string; /** Athens calendar day, from the server. */ today: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].meeting
    const { loss } = riskToolsCopy[language]
    const range = useRange()
    const severity = useSeverityLabel()
    const id = useId()
    const [date, setDate] = useState(today)
    const saved = meetings.find((m) => m.date === date)
    // Today's record, if there is one, is continued and not started again.
    const [topics, setTopics] = useState<readonly string[]>(saved?.topics ?? [])
    const [note, setNote] = useState(saved?.note ?? "")
    const [next, setNext] = useState(saved?.next ?? "")
    const [removing, setRemoving] = useState<SavedMeeting | null>(null)
    const [busy, start] = useTransition()
    const toggle = (topic: string) => setTopics((all) => (all.includes(topic) ? all.filter((t) => t !== topic) : [...all, topic]))
    const moveTo = (day: string) => {
        setDate(day)
        const other = meetings.find((m) => m.date === day)
        // Another day's record replaces the form; an empty day keeps what was just typed.
        if (other) { setTopics(other.topics); setNote(other.note); setNext(other.next ?? "") }
    }
    const save = () => start(async () => {
        const result = await saveClientMeeting({ customerId, meeting: { date, topics: [...topics], note, next: next || undefined } }).catch(() => ({ success: false }))
        if (result.success) toast.success(copy.saved); else toast.error(copy.failed)
    })

    const item = (key: string, topic: string, extra?: ReactNode, href?: string) => (
        <li key={key} className="flex items-start gap-3 py-2">
            <label className="flex min-h-6 min-w-0 flex-1 cursor-pointer items-start gap-3">
                <input type="checkbox" checked={topics.includes(topic)} onChange={() => toggle(topic)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                <span className="min-w-0"><span className="block text-sm text-foreground [overflow-wrap:anywhere]">{topic}</span>{extra && <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">{extra}</span>}</span>
            </label>
            {href && <Link href={href} aria-label={`${loss.openPolicy}: ${topic}`} className="inline-flex min-h-6 shrink-0 items-center text-caption font-semibold text-foreground underline underline-offset-4 print:hidden">{advisorRiskCopy[language].business.openPlan}</Link>}
        </li>
    )
    const group = (title: string, items: ReactNode[], after?: ReactNode) => items.length > 0 && (
        <div className="break-inside-avoid"><h3 className="text-sm font-semibold">{title}</h3><ul className="divide-y divide-border">{items}</ul>{after}</div>
    )
    const planHref = `/customers/${customerId}/risk`

    return (
        <div className="space-y-6">
            <PrintSheet id="meeting-sheet" />
            <section id="meeting-sheet" aria-labelledby="meeting-agenda" className="pw-card pw-pad space-y-5">
                <p className="hidden text-title font-semibold print:block">{name} · {formatDate(today, language)}</p>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-60">
                        <h2 id="meeting-agenda" className="text-body-lg font-semibold">{copy.agenda}</h2>
                        <p className="mt-0.5 text-caption text-muted-foreground print:hidden">{copy.agendaLead}</p>
                    </div>
                    <button type="button" className="pw-soft-button print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden="true" />{copy.print}</button>
                </div>
                {agendaEmpty(agenda, tasks.length) && <p className="text-sm text-muted-foreground">{copy.empty}</p>}
                {group(copy.renewals, agenda.renewals.map((r) => item(r.id, r.title, copy.ends.replace("{date}", formatDate(r.ends, language)), `/customers/${customerId}/policy/${r.id}`)))}
                {group(copy.reviews, agenda.reviews.map(({ risk, overdue, changed }) => item(risk.id, risk.name, <>{overdue && <span className={warn}>{copy.overdue}</span>}{changed && <span className={warn}>{copy.changed}</span>}{risk.decision?.note}</>)))}
                {group(copy.decide, agenda.decide.map((risk) => item(risk.id, risk.name, severity(risk.priority))),
                    agenda.more > 0 && <Link href={planHref} className="inline-flex min-h-11 items-center text-caption font-semibold underline underline-offset-4 print:hidden">{agenda.more === 1 ? copy.moreRisksOne : copy.moreRisks.replace("{count}", String(agenda.more))}</Link>)}
                {group(copy.losses, agenda.losses.map(({ subject, result }) => item(subject.key, copy.left.replace("{event}", loss.events_[subject.event].name).replace("{amount}", range(result.left)), subject.choices.length > 1 ? subject.policies[0]?.title : undefined)))}
                {group(copy.ask, agenda.ask.map(({ fact, risks }) => item(fact, fact, copy.asks.replace("{risks}", risks.slice(0, 3).join(", ") + (risks.length > 3 ? ` +${risks.length - 3}` : "")))),
                    <Link href="/questionnaires" className="inline-flex min-h-11 items-center text-caption font-semibold underline underline-offset-4 print:hidden">{copy.askBy}</Link>)}
                {group(copy.tasks, tasks.map((task) => item(task.id, task.title, task.due ? copy.due.replace("{date}", formatDate(task.due, language)) : undefined)))}
                {agenda.decide.length > 0 && <SeverityCaveat audience="agent" className="!mt-0 text-foreground" />}
            </section>

            <form className="pw-card pw-pad space-y-4" onSubmit={(event) => { event.preventDefault(); save() }}>
                <h2 className="text-body-lg font-semibold">{copy.record}</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label htmlFor={`${id}-date`} className="mb-1 block text-caption font-semibold">{copy.date}</label>
                        <input id={`${id}-date`} type="date" required max={today} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={date} onChange={(e) => moveTo(e.target.value)} />
                    </div>
                    <div>
                        <label htmlFor={`${id}-next`} className="mb-1 block text-caption font-semibold">{copy.next}</label>
                        <input id={`${id}-next`} type="date" min={today} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby={`${id}-next-help`} />
                        <p id={`${id}-next-help`} className="mt-1 text-caption text-muted-foreground">{copy.nextHelp}</p>
                    </div>
                </div>
                <label className="block text-caption font-semibold"><span className="mb-1 block">{copy.note}</span>
                    <textarea className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" rows={4} maxLength={4000} placeholder={copy.noteHelp} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <p className="max-w-prose text-caption text-muted-foreground">{copy.private}</p>
                <button type="submit" className="pw-primary-button" disabled={busy || !date || (topics.length === 0 && !note.trim() && !next)} aria-busy={busy}>{busy ? copy.saving : copy.save}</button>
            </form>

            <section aria-labelledby="meeting-history" className="space-y-3">
                <h2 id="meeting-history" className="text-body-lg font-semibold">{copy.history}</h2>
                {meetings.length === 0 ? <p className="text-sm text-muted-foreground">{copy.historyEmpty}</p> : <ul className="space-y-3">{meetings.map((meeting) => (
                    <li key={meeting.id} className="pw-card space-y-2 p-4 sm:px-5">
                        <div className="flex items-start justify-between gap-3">
                            <h3 className="text-sm font-semibold tabular-nums">{formatDate(meeting.date, language)}</h3>
                            <button type="button" className="pw-soft-button" onClick={() => setRemoving(meeting)} aria-label={`${copy.remove}: ${formatDate(meeting.date, language)}`}>{copy.remove}</button>
                        </div>
                        {meeting.note && <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{meeting.note}</p>}
                        {meeting.topics.length > 0 && <p className="text-caption text-muted-foreground [overflow-wrap:anywhere]">{copy.discussed}: {meeting.topics.join(", ")}</p>}
                        {meeting.next && <p className="text-caption text-muted-foreground">{copy.nextOn.replace("{date}", formatDate(meeting.next, language))}</p>}
                    </li>
                ))}</ul>}
            </section>
            <ConfirmDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)} title={copy.confirm} description={removing ? formatDate(removing.date, language) : undefined} confirmLabel={copy.remove} destructive
                onConfirm={async () => {
                    const result = await removeClientMeeting({ customerId, entryId: removing!.id }).catch(() => ({ success: false }))
                    if (result.success) toast.success(copy.removed); else toast.error(copy.failed)
                }} />
        </div>
    )
}
