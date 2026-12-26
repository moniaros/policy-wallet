"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Building2, Download, ListChecks } from "lucide-react"
import { toast } from "sonner"
import { createSelfTask } from "@/app/(protected)/tasks/taskActions"
import { ContactLink } from "@/components/agent/ContactLink"
import { ShowMore, useShowMore } from "@/components/ui/ShowMore"
import { useLanguage } from "@/contexts/LanguageContext"
import { csvCell } from "@/lib/csv/csv-cell"
import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { NO_AREA, areaId, areaName, byArea, byInsurer, callOrder, cannotCompare, totalsOf, underinsured, type InsuredBuilding } from "@/lib/risk/exposure"
import { PERILS, type CoverState, type Peril } from "@/lib/risk/policy-facts"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"
import { cn } from "@/lib/utils"

const STATES = ["no", "unstated", "yes"] as const
const STATE_TONE: Record<CoverState, string> = {
    yes: "bg-status-success-tint text-status-success",
    no: "bg-status-danger-tint text-status-danger",
    unstated: "bg-status-warning-tint text-status-warning",
}

export interface ExposureFilters { peril: Peril; area: string; code: string }

export function ExposureView({ rows, truncated, initial, today }: { rows: InsuredBuilding[]; truncated: boolean; initial: ExposureFilters; today: string }) {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].exposure
    const extra = advisorRiskCopy[language].exposure
    const router = useRouter()
    const pathname = usePathname()
    const [filters, setFilters] = useState(initial)
    const [state, setState] = useState<CoverState | "all" | "under">("all")
    const [busy, start] = useTransition()
    const { peril, area, code } = filters
    const link = (f: ExposureFilters) => `${pathname}?${new URLSearchParams({ peril: f.peril, ...(f.area ? { area: f.area } : {}), ...(f.code ? { code: f.code } : {}) })}`
    // The address follows the filters, so a list can be reopened from a task.
    const change = (next: Partial<ExposureFilters>) => {
        const value = { ...filters, ...next }
        setFilters(value)
        window.history.replaceState(null, "", link(value))
    }
    const nameOf = (id: string) => (id === NO_AREA ? copy.noArea : areaName(id, language))

    const areas = useMemo(() => byArea(rows, peril), [rows, peril])
    const selected = useMemo(() => rows.filter((r) =>
        (!area || (areaId(r.postcode) ?? NO_AREA) === area) && (!code || !!r.postcode?.startsWith(code))), [rows, area, code])
    const totals = totalsOf(selected, peril)
    const insurers = byInsurer(selected)
    const under = selected.filter(underinsured).length
    const unknown = selected.filter(cannotCompare).length
    const list = callOrder(selected.filter((r) => state === "all" || (state === "under" ? underinsured(r) : r.cover[peril] === state)), peril)
    const { visible, more } = useShowMore(list, 15, `${peril}|${area}|${code}|${state}`)
    const money = (value: number) => formatCurrency(value, language)
    const place = [area ? nameOf(area) : code ? "" : copy.allAreas, code].filter(Boolean).join(" ")

    if (rows.length === 0) return (
        <div className="pw-card pw-pad flex flex-col items-start gap-2">
            <Building2 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-body-lg font-semibold">{copy.empty}</h2>
            <p className="max-w-prose text-sm text-muted-foreground">{copy.emptyLead}</p>
        </div>
    )

    const addTask = () => start(async () => {
        const result = await createSelfTask({
            title: copy.taskTitle.replace("{peril}", copy.perils[peril]).replace("{area}", place).slice(0, 200),
            type: "reminder", priority: "high", dueDate: today, actionUrl: link(filters), actionLabel: copy.taskOpen,
        }).catch(() => ({ success: false }))
        if (result.success) { toast.success(copy.taskSaved); router.refresh() } else toast.error(copy.taskFailed)
    })
    const download = () => {
        const lines = [
            [copy.client, "Email", riskToolsCopy[language].exposure.building, copy.postcode, copy.insurer, copy.sum, extra.rebuild, `${copy.state}: ${copy.perils[peril]}`],
            ...list.map((r) => [r.client, r.email && !isSyntheticNoEmailAddress(r.email) ? r.email : "", r.title, r.postcode ?? "", r.insurer, r.sum ?? "", r.rebuild ?? "", copy.states[r.cover[peril]]]),
        ].map((line) => line.map(csvCell).join(","))
        const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }))
        const anchor = Object.assign(document.createElement("a"), { href: url, download: `exposure-${peril}-${area || "all"}.csv` })
        anchor.click()
        URL.revokeObjectURL(url)
    }

    return (
        <div className="space-y-5">
            {truncated && <p role="status" className="text-sm text-status-warning">{copy.truncated}</p>}
            <section className="pw-card pw-pad space-y-4">
                <div role="group" aria-label={copy.peril} className="pw-segmented">
                    {PERILS.map((value) => <button key={value} type="button" aria-pressed={peril === value} onClick={() => change({ peril: value })} className="pw-segment min-h-11">{copy.perils[value]}</button>)}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.area}</span>
                        <select className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" value={area} onChange={(e) => change({ area: e.target.value })}>
                            <option value="">{copy.allAreas} ({rows.length})</option>
                            {areas.map((a) => <option key={a.id} value={a.id}>{nameOf(a.id)} ({a.buildings})</option>)}
                        </select>
                    </label>
                    <label className="text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.postcode}</span>
                        <input className="pw-input pw-input-sm w-full text-base font-normal tabular-nums sm:text-sm" inputMode="numeric" maxLength={6} placeholder={copy.postcodeHelp} value={code} onChange={(e) => change({ code: e.target.value.replace(/\D/g, "").slice(0, 5) })} />
                    </label>
                </div>
            </section>

            <div role="status"><dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border py-4 sm:grid-cols-4">
                <div><dt className="text-caption text-muted-foreground">{copy.buildings}</dt><dd className="text-lg font-semibold tabular-nums">{formatNumber(totals.buildings, language)}</dd></div>
                <div><dt className="text-caption text-muted-foreground">{copy.clients}</dt><dd className="text-lg font-semibold tabular-nums">{formatNumber(totals.clients, language)}</dd></div>
                <div className="col-span-2"><dt className="text-caption text-muted-foreground">{copy.sum}</dt><dd className="text-lg font-semibold tabular-nums">{money(totals.sum)}
                    {totals.noSum > 0 && <span className="block text-caption font-normal text-muted-foreground">{copy.noSum.replace("{count}", String(totals.noSum))}</span>}</dd></div>
            </dl></div>

            <section aria-labelledby="exposure-list" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-60">
                        <h2 id="exposure-list" className="text-body-lg font-semibold">{copy.list}</h2>
                        <p className="mt-0.5 text-caption text-muted-foreground">{copy.listLead}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="pw-soft-button" onClick={addTask} disabled={busy || selected.length === 0} aria-busy={busy}><ListChecks className="h-4 w-4" aria-hidden="true" />{copy.task}</button>
                        <button type="button" className="pw-soft-button" onClick={download} disabled={list.length === 0}><Download className="h-4 w-4" aria-hidden="true" />{copy.export}</button>
                    </div>
                </div>
                <div className="pw-scroll-strip -mx-4 px-4 sm:mx-0 sm:px-0">
                    <div role="group" aria-label={copy.show} className="pw-segmented">
                        <button type="button" aria-pressed={state === "all"} onClick={() => setState("all")} className="pw-segment min-h-11">{copy.all} ({totals.buildings})</button>
                        {STATES.map((value) => <button key={value} type="button" aria-pressed={state === value} onClick={() => setState(value)} className="pw-segment min-h-11">{copy.states[value]} ({totals.state[value]})</button>)}
                        <button type="button" aria-pressed={state === "under"} onClick={() => setState("under")} aria-label={`${extra.under} (${under})`} className="pw-segment min-h-11">{extra.underShort} ({under})</button>
                    </div>
                </div>
                {state === "under" && <div className="max-w-prose space-y-1 text-caption leading-relaxed text-muted-foreground">
                    <p>{extra.lead}</p>
                    {unknown > 0 && <p>{extra.unknown.replace("{count}", String(unknown))}</p>}
                </div>}
                {list.length === 0
                    ? <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground"><p>{copy.emptyFilter}</p><button type="button" className="pw-soft-button" onClick={() => { setState("all"); change({ area: "", code: "" }) }}>{copy.clear}</button></div>
                    : <ul className="divide-y divide-border">{visible.map((row) => (
                        <li key={row.policyId} className="flex items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <Link href={`/customers/${row.clientId}/risk`} className="inline-flex min-h-6 items-center text-sm font-semibold hover:underline [overflow-wrap:anywhere]">{row.client}</Link>
                                <p className="text-caption text-muted-foreground [overflow-wrap:anywhere]">{[row.title, row.title.includes(row.postcode ?? "\0") ? null : row.postcode, row.insurer].filter(Boolean).join(" · ")}</p>
                                <p className="mt-1 flex flex-wrap items-center gap-2 text-caption">
                                    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 font-semibold", STATE_TONE[row.cover[peril]])}>{copy.states[row.cover[peril]]}</span>
                                    {row.sum !== null && <span className="tabular-nums">{underinsured(row) ? extra.detail.replace("{sum}", money(row.sum)).replace("{rebuild}", money(row.rebuild!)) : money(row.sum)}</span>}
                                </p>
                            </div>
                            <ContactLink name={row.client} phone={row.phone} email={row.email} />
                        </li>
                    ))}</ul>}
                <ShowMore {...more} />
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
                <section aria-labelledby="exposure-areas">
                    <h2 id="exposure-areas" className="text-body-lg font-semibold">{copy.byArea}</h2>
                    <ul className="mt-2 divide-y divide-border">{areas.slice(0, 12).map((a) => (
                        <li key={a.id}><button type="button" aria-pressed={area === a.id} onClick={() => change({ area: area === a.id ? "" : a.id })} className={cn("flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left text-sm hover:underline", area === a.id && "font-semibold")}>
                            <span className="min-w-0">{nameOf(a.id)}</span>
                            <span className="shrink-0 text-right text-caption tabular-nums text-muted-foreground">{copy.stated}: {copy.shareOf.replace("{count}", String(a.state.yes)).replace("{total}", String(a.buildings))}</span>
                        </button></li>
                    ))}</ul>
                </section>
                {insurers.length > 0 && <section aria-labelledby="exposure-insurers">
                    <h2 id="exposure-insurers" className="text-body-lg font-semibold">{copy.byInsurer}</h2>
                    <p className="mt-0.5 text-caption text-muted-foreground">{copy.insurerLead}</p>
                    <ul className="mt-2 space-y-3">{insurers.slice(0, 8).map((i) => (
                        <li key={i.insurer} className="text-sm">
                            <span className="flex items-baseline justify-between gap-4"><span className="min-w-0 [overflow-wrap:anywhere]">{i.insurer}</span><span className="shrink-0 text-caption tabular-nums text-muted-foreground">{i.buildings}{i.sum > 0 && ` · ${money(i.sum)}`}</span></span>
                            <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><span className="block h-full rounded-full bg-primary" style={{ width: `${(i.buildings / selected.length) * 100}%` }} /></span>
                        </li>
                    ))}</ul>
                </section>}
            </div>
            <div className="max-w-prose space-y-2 text-caption leading-relaxed text-muted-foreground">
                {selected.some((r) => r.business) && <p>{copy.business}</p>}
                <p>{copy.basis}</p>
            </div>
        </div>
    )
}
