"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { CalendarCheck, ChevronDown, Download, ListChecks, Users } from "lucide-react"
import { toast } from "sonner"
import { createSelfTask } from "@/app/(protected)/tasks/taskActions"
import { ContactLink } from "@/components/agent/ContactLink"
import { SeverityCaveat } from "@/components/gaps/SeverityCaveat"
import { EmptyState } from "@/components/ui/EmptyState"
import { ListSearch } from "@/components/ui/ListSearch"
import { ShowMore, useShowMore } from "@/components/ui/ShowMore"
import { useLanguage } from "@/contexts/LanguageContext"
import { csvCell } from "@/lib/csv/csv-cell"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { formatDate, formatNumber } from "@/lib/i18n/format"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { REGISTER_VIEWS, byClient, byPriority, byRisk, needsLook, registerTotals, type Register, type RegisterClient, type RegisterGroup, type RegisterRow, type RegisterViewId } from "@/lib/risk/register"
import { matchesQuery } from "@/lib/text/fold"
import { cn } from "@/lib/utils"
import { useSeverityLabel } from "./RiskPlan"

const tag = "inline-flex items-center rounded-full px-2.5 py-0.5 text-caption font-semibold"
const quiet = cn(tag, "bg-neutral-100 text-foreground dark:bg-neutral-800")
const warn = cn(tag, "bg-status-warning-tint text-status-warning")

export function RegisterView({ register, initial, today }: { register: Register; initial: { view: RegisterViewId; risk: string }; /** Athens calendar day, from the server. */ today: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    const pathname = usePathname()
    const [view, setView] = useState(initial.view)
    const [query, setQuery] = useState("")
    const totals = useMemo(() => registerTotals(register), [register])
    const clients = useMemo(() => new Map(register.clients.map((c) => [c.id, c])), [register])
    const nameOf = (id: string) => clients.get(id)?.name ?? ""
    const show = (next: RegisterViewId) => {
        setView(next)
        setQuery("")
        window.history.replaceState(null, "", `${pathname}?view=${next}`)
    }

    if (register.clients.length === 0 && register.failed === 0) return (
        <EmptyState icon={Users} headline={copy.empty} description={copy.emptyLead} cta={{ label: copy.add, href: "/customers" }} />
    )

    const risks = byRisk(register.rows).filter((g) => matchesQuery(query, register.names[g.id]))
    const people = byClient(register.rows).filter((g) => matchesQuery(query, nameOf(g.id)))
    const review = register.rows.filter(needsLook)
        .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.due ?? "9").localeCompare(b.due ?? "9") || nameOf(a.clientId).localeCompare(nameOf(b.clientId), "el"))
    const figures = [[copy.clients, totals.clients], [copy.undecided, totals.undecided], [copy.noDecision, totals.noDecision], [copy.look, totals.look]] as const

    return (
        <div className="space-y-5">
            <div role="status"><dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border py-4 sm:grid-cols-4">
                {figures.map(([label, value]) => <div key={label}><dt className="text-caption text-muted-foreground">{label}</dt><dd className="text-lg font-semibold tabular-nums">{formatNumber(value, language)}</dd></div>)}
            </dl></div>
            {register.failed > 0 && <p role="status" className="text-sm text-status-warning">{copy.failed.replace("{count}", String(register.failed))}</p>}
            {register.total > register.clients.length + register.failed && <p role="status" className="text-sm text-status-warning">{copy.truncated.replace("{shown}", String(register.clients.length)).replace("{total}", String(register.total))}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="pw-scroll-strip -mx-4 max-w-[100vw] px-4 sm:mx-0 sm:px-0">
                    <div role="group" aria-label={copy.views} className="pw-segmented">
                        {REGISTER_VIEWS.map((id) => <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)} className="pw-segment min-h-11">{copy[id]}{id === "review" && totals.look > 0 && ` (${totals.look})`}</button>)}
                    </div>
                </div>
                <ExportButton register={register} nameOf={nameOf} />
            </div>
            {view !== "review" && <ListSearch value={query} onChange={setQuery} label={view === "risk" ? copy.searchRisk : copy.search} />}

            {view === "risk" && <RiskGroups key="risk" groups={risks} names={register.names} clients={clients} opened={initial.risk} today={today} resetKey={query} />}
            {view === "client" && <ClientGroups key="client" groups={people} clients={clients} resetKey={query} />}
            {view === "review" && <ReviewRows rows={review} names={register.names} clients={clients} />}

            <SeverityCaveat audience="agent" className="!mt-0 text-foreground" />
            <div className="max-w-prose space-y-1 text-caption leading-relaxed text-muted-foreground">
                {totals.notShared > 0 && <p>{copy.notSharedCount.replace("{count}", String(totals.notShared))}</p>}
                <p>{copy.basis}</p>
            </div>
        </div>
    )
}

const Missing = () => {
    const { language } = useLanguage()
    return <p className="text-sm text-muted-foreground">{advisorRiskCopy[language].register.noMatch}</p>
}

function RiskGroups({ groups, names, clients, opened, today, resetKey }: { groups: RegisterGroup[]; names: Record<string, string>; clients: Map<string, RegisterClient>; opened: string; today: string; resetKey: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    if (groups.length === 0) return <Missing />
    // A risk nobody can judge yet is a question to ask, not a finding: it goes below, folded.
    const factsOnly = groups.filter((g) => g.open + g.decided === 0 && g.check > 0)
    const known = groups.filter((g) => !factsOnly.includes(g))
    // A list opened from a task shows that risk first.
    const list = opened ? [...known.filter((g) => g.id === opened), ...known.filter((g) => g.id !== opened)] : known
    const rows = (items: RegisterGroup[]) => (
            <ul className="space-y-3">{items.map((group) => (
                <li key={group.id}>
                    <details className="group pw-card" open={group.id === opened}>
                        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 p-4 sm:px-5 [&::-webkit-details-marker]:hidden">
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-foreground">{names[group.id]}</span>
                                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-caption tabular-nums text-muted-foreground">
                                    <span>{copy.openOf.replace("{open}", String(group.open))}</span>
                                    {group.decided > 0 && <span>{copy.decided.replace("{count}", String(group.decided))}</span>}
                                    {group.uninsured > 0 && group.uninsured !== group.open && <span>{copy.uninsured.replace("{count}", String(group.uninsured))}</span>}
                                    {group.check > 0 && <span>{copy.check.replace("{count}", String(group.check))}</span>}
                                </span>
                            </span>
                            <ChevronDown aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
                        </summary>
                        <RiskClients group={group} name={names[group.id]} clients={clients} today={today} />
                    </details>
                </li>
            ))}</ul>
    )
    return (
        <>
            {rows(list)}
            {factsOnly.length > 0 && <details className="group/facts" open={!!resetKey || known.length === 0 || factsOnly.some((g) => g.id === opened)}>
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-body-lg font-semibold text-foreground">{copy.factsOnly} <span className="tabular-nums text-muted-foreground">({factsOnly.length})</span><ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open/facts:rotate-180" /></summary>
                <p className="mb-3 text-caption text-muted-foreground">{copy.factsOnlyLead}</p>
                {rows(factsOnly)}
            </details>}
        </>
    )
}

function RiskClients({ group, name, clients, today }: { group: RegisterGroup; name: string; clients: Map<string, RegisterClient>; today: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    const router = useRouter()
    const severity = useSeverityLabel()
    const [busy, start] = useTransition()
    const open = group.rows.filter((r) => r.state === "open").sort(byPriority)
    const { visible, more } = useShowMore([...open, ...group.rows.filter((r) => r.state === "check")], 10)
    const addTask = () => start(async () => {
        const result = await createSelfTask({
            title: copy.taskTitle.replace("{risk}", name).slice(0, 200), type: "reminder", priority: "high", dueDate: today,
            actionUrl: `/insights/book?view=risk&risk=${group.id}`, actionLabel: copy.taskOpen,
        }).catch(() => ({ success: false }))
        if (result.success) { toast.success(copy.taskSaved); router.refresh() } else toast.error(copy.taskFailed)
    })
    return (
        <div className="space-y-3 border-t border-border p-4 sm:px-5">
            {open.length === 0
                ? group.check === 0 && <p className="text-sm text-muted-foreground">{copy.allDecided}</p>
                : <button type="button" className="pw-soft-button" onClick={addTask} disabled={busy} aria-busy={busy} aria-label={`${copy.task}: ${name}`}><ListChecks className="h-4 w-4" aria-hidden="true" />{copy.task}</button>}
            <ul className="divide-y divide-border">{visible.map((row) => {
                const client = clients.get(row.clientId)
                return client && (
                    <li key={row.clientId} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                            <Link href={`/customers/${row.clientId}/risk#${row.riskId}`} className="inline-flex min-h-6 items-center text-sm font-semibold hover:underline [overflow-wrap:anywhere]">{client.name}</Link>
                            <p className="text-caption text-muted-foreground">{row.state === "check" ? copy.missing : severity(row.priority)}{!client.shared && ` · ${copy.notShared}`}</p>
                        </div>
                        <ContactLink name={client.name} phone={client.phone} email={client.email} />
                    </li>
                )
            })}</ul>
            <ShowMore {...more} />
        </div>
    )
}

function ClientGroups({ groups, clients, resetKey }: { groups: RegisterGroup[]; clients: Map<string, RegisterClient>; resetKey: string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    const { visible, more } = useShowMore(groups, 20, resetKey)
    if (groups.length === 0) return <Missing />
    return (
        <>
            <ul className="divide-y divide-border">{visible.map((group) => {
                const client = clients.get(group.id)
                if (!client) return null
                const parts = [
                    copy.openOf.replace("{open}", String(group.open)),
                    group.urgent > 0 && copy.urgent.replace("{count}", String(group.urgent)),
                    group.check > 0 && copy.check.replace("{count}", String(group.check)),
                ].filter(Boolean)
                return (
                    <li key={group.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                            <Link href={`/customers/${group.id}/risk`} className="inline-flex min-h-6 items-center text-sm font-semibold hover:underline [overflow-wrap:anywhere]">{client.name}</Link>
                            <p className="text-caption tabular-nums text-muted-foreground">{parts.join(" · ")}</p>
                            {(group.look > 0 || !client.shared) && <p className="mt-1 flex flex-wrap gap-1.5">
                                {group.look > 0 && <span className={warn}>{copy.look}: {group.look}</span>}
                                {!client.shared && <span className={quiet}>{copy.notShared}</span>}
                            </p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                            <Link href={`/customers/${group.id}/risk?view=meeting`} aria-label={`${copy.meeting}: ${client.name}`} title={copy.meeting} className="pw-soft-button h-11 max-sm:w-11 max-sm:px-0"><CalendarCheck className="h-4 w-4" aria-hidden="true" /><span className="max-sm:sr-only">{copy.meeting}</span></Link>
                            <ContactLink name={client.name} phone={client.phone} email={client.email} />
                        </div>
                    </li>
                )
            })}</ul>
            <ShowMore {...more} />
        </>
    )
}

function ReviewRows({ rows, names, clients }: { rows: RegisterRow[]; names: Record<string, string>; clients: Map<string, RegisterClient> }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    const { choices } = riskToolsCopy[language].plan
    const { visible, more } = useShowMore(rows, 20)
    if (rows.length === 0) return <p className="pw-card pw-pad text-sm text-muted-foreground">{copy.reviewEmpty}</p>
    return (
        <>
            <ul className="divide-y divide-border">{visible.map((row) => {
                const client = clients.get(row.clientId)
                return client && (
                    <li key={`${row.clientId}:${row.riskId}`} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                            <Link href={`/customers/${row.clientId}/risk#${row.riskId}`} className="inline-flex min-h-6 items-center text-sm font-semibold hover:underline [overflow-wrap:anywhere]">{client.name}</Link>
                            <p className="text-sm text-foreground">{names[row.riskId]}{row.choice && ` · ${choices[row.choice].name}`}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
                                {row.overdue && <span className={warn}>{copy.overdue}</span>}
                                {row.changed && <span className={warn}>{copy.changed}</span>}
                                {row.due && <span>{copy.due.replace("{date}", formatDate(row.due, language))}</span>}
                            </p>
                        </div>
                        <ContactLink name={client.name} phone={client.phone} email={client.email} />
                    </li>
                )
            })}</ul>
            <ShowMore {...more} />
        </>
    )
}

function ExportButton({ register, nameOf }: { register: Register; nameOf: (id: string) => string }) {
    const { language } = useLanguage()
    const copy = advisorRiskCopy[language].register
    const { plan, exposure } = riskToolsCopy[language]
    const severity = useSeverityLabel()
    const download = () => {
        const lines = [
            [exposure.client, copy.risk, copy.status, copy.priority, copy.decision, plan.due],
            ...register.rows.map((r) => [nameOf(r.clientId), register.names[r.riskId], plan.status[r.status], r.status === "needs_review" || r.status === "already_covered" ? "" : severity(r.priority), r.choice ? plan.choices[r.choice].name : "", r.due ?? ""]),
        ].map((line) => line.map(csvCell).join(","))
        const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }))
        Object.assign(document.createElement("a"), { href: url, download: "risk-register.csv" }).click()
        URL.revokeObjectURL(url)
    }
    return <button type="button" className="pw-soft-button" onClick={download}><Download className="h-4 w-4" aria-hidden="true" />{copy.export}</button>
}
