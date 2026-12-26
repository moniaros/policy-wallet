"use client"

import { useId, useState, useTransition } from "react"
import Link from "next/link"
import { ChevronDown } from "lucide-react"
import { toast } from "sonner"
import { clearRiskDecision, saveRiskDecision } from "@/app/(protected)/protection/risk-actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatDate } from "@/lib/i18n/format"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { RESPONSIBLE, TREATMENTS, changedSince, type Responsible, type Treatment } from "@/lib/risk/decisions"
import type { PlanRisk, RiskWorkspace } from "@/lib/risk/workspace"
import { SeverityCaveat } from "@/components/gaps/SeverityCaveat"
import { describeSeverity } from "@/lib/gaps/severity-display"
import { cn } from "@/lib/utils"

const tag = "inline-flex items-center rounded-full px-2.5 py-0.5 text-caption font-semibold"

/** The one severity vocabulary (lib/gaps/severity-display.ts); its caveat is printed above the list. */
export function useSeverityLabel() {
    const { t } = useLanguage()
    return (priority: PlanRisk["priority"]) => t.dashboard.home[describeSeverity(priority).labelKey.split(".").at(-1) as "recPriorityHigh"]
}

/** Groups the register the way it is worked: decide, follow, find out, know. */
export function planGroups(risks: readonly PlanRisk[]) {
    const undecided = risks.filter((r) => !r.decision)
    return {
        open: undecided.filter((r) => r.status === "protection_gap" || r.status === "opportunity" || r.status === "applicable"),
        decided: risks.filter((r) => r.decision && !r.decision.done),
        check: undecided.filter((r) => r.status === "needs_review"),
        covered: undecided.filter((r) => r.status === "already_covered"),
        finished: risks.filter((r) => r.decision?.done),
    }
}

function DecisionForm({ risk, customerId, onDone }: { risk: PlanRisk; customerId?: string; onDone: () => void }) {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].plan
    const people = customerId ? copy.people : copy.peopleOwn
    const id = useId()
    const [choice, setChoice] = useState<Treatment | null>(risk.decision?.choice ?? null)
    const [who, setWho] = useState<Responsible>(risk.decision?.who ?? (customerId ? "advisor" : "client"))
    const [due, setDue] = useState(risk.decision?.due ?? "")
    const [note, setNote] = useState(risk.decision?.note ?? "")
    const [busy, start] = useTransition()
    const run = (work: () => Promise<{ success: boolean }>) => start(async () => {
        const result = await work().catch(() => ({ success: false }))
        if (result.success) { toast.success(copy.saved); onDone() } else toast.error(copy.failed)
    })
    return (
        <form className="space-y-4 border-t border-border pt-4" onSubmit={(event) => {
            event.preventDefault()
            if (choice) run(() => saveRiskDecision({ customerId, riskId: risk.id, decision: { choice, who, due: due || undefined, note, done: risk.decision?.done ?? false, seen: risk.status } }))
        }}>
            <fieldset>
                <legend className="mb-2 text-caption font-semibold text-foreground">{copy.choice}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    {TREATMENTS.map((value) => (
                        <label key={value} className="pw-subcard flex cursor-pointer items-start gap-3 p-3 has-[:checked]:outline has-[:checked]:outline-2 has-[:checked]:outline-primary">
                            <input type="radio" name={`${id}-choice`} value={value} checked={choice === value} onChange={() => setChoice(value)} required className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-foreground">{copy.choices[value].name}</span>
                                <span className="block text-caption text-muted-foreground">{copy.choices[value].lead}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.who}</span>
                    <select className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" value={who} onChange={(e) => setWho(e.target.value as Responsible)}>
                        {RESPONSIBLE.map((value) => <option key={value} value={value}>{people[value]}</option>)}
                    </select>
                </label>
                <div>
                    <label htmlFor={`${id}-due`} className="mb-1 block text-caption font-semibold text-foreground">{copy.due}</label>
                    <input id={`${id}-due`} type="date" className="pw-input pw-input-sm w-full text-base sm:text-sm" value={due} onChange={(e) => setDue(e.target.value)} aria-describedby={`${id}-due-help`} />
                    <p id={`${id}-due-help`} className="mt-1 text-caption text-muted-foreground">{copy.dueHelp}</p>
                </div>
            </div>
            <label className="block text-caption font-semibold text-foreground"><span className="mb-1 block">{copy.note} <span className="font-normal text-muted-foreground">({copy.noteHelp})</span></span>
                <textarea className="pw-input pw-input-sm w-full text-base font-normal sm:text-sm" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
                <button type="submit" className="pw-primary-button" disabled={busy || !choice} aria-busy={busy}>{busy ? copy.saving : copy.save}</button>
                <button type="button" className="pw-soft-button" onClick={onDone} disabled={busy}>{copy.cancel}</button>
                {risk.decision && <button type="button" className="pw-soft-button sm:ml-auto" disabled={busy} onClick={() => run(() => clearRiskDecision({ customerId, riskId: risk.id }))}>{copy.clear}</button>}
            </div>
        </form>
    )
}

function RiskRow({ risk, customerId, today }: { risk: PlanRisk; customerId?: string; today: string }) {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].plan
    const severity = useSeverityLabel()
    const people = customerId ? copy.people : copy.peopleOwn
    const [open, setOpen] = useState(false)
    const [editing, setEditing] = useState(false)
    const [busy, start] = useTransition()
    const decision = risk.decision
    const overdue = !!decision?.due && !decision.done && decision.due < today
    const toggleDone = () => decision && start(async () => {
        const { savedAt: _savedAt, ...rest } = decision
        const result = await saveRiskDecision({ customerId, riskId: risk.id, decision: { ...rest, done: !decision.done, seen: risk.status } }).catch(() => ({ success: false }))
        if (result.success) toast.success(copy.saved); else toast.error(copy.failed)
    })
    return (
        <li id={risk.id} className="pw-card scroll-mt-24 space-y-3 p-4 target:outline target:outline-2 target:outline-primary sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1 basis-60">
                    <h3 className="text-sm font-semibold text-foreground">{risk.name}</h3>
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {risk.status !== "already_covered" && risk.status !== "needs_review" && <span className={cn(tag, "bg-neutral-100 text-foreground dark:bg-neutral-800")}>{severity(risk.priority)}</span>}
                        <span className={cn(tag, "bg-neutral-100 text-foreground dark:bg-neutral-800")}>{copy.status[risk.status]}</span>
                        {decision && !decision.done && changedSince(decision, risk.status) && <span className={cn(tag, "bg-status-warning-tint text-status-warning")}>{copy.changed}</span>}
                        {overdue && <span className={cn(tag, "bg-status-warning-tint text-status-warning")}>{copy.overdue}</span>}
                    </p>
                    {decision && (
                        <p className="mt-2 text-sm text-foreground">
                            <span className="font-semibold">{copy.choices[decision.choice].name}</span>
                            {" · "}{people[decision.who]}
                            {decision.due && !decision.done && <>{" · "}{copy.dueOn.replace("{date}", formatDate(decision.due, language))}</>}
                            {decision.done && <>{" · "}{copy.done}</>}
                        </p>
                    )}
                    {decision?.note && <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{decision.note}</p>}
                    {risk.missing.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{copy.missing}: {risk.missing.join(", ")}</p>}
                    {risk.coveredBy.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{copy.coveredBy}: {risk.coveredBy.join(", ")}</p>}
                </div>
                <div className="flex flex-wrap gap-2 max-sm:w-full">
                    {decision && <button type="button" className="pw-soft-button" onClick={toggleDone} disabled={busy} aria-label={`${decision.done ? copy.reopen : copy.markDone}: ${risk.name}`}>{decision.done ? copy.reopen : copy.markDone}</button>}
                    {!editing && <button type="button" className="pw-soft-button" onClick={() => { setEditing(true); setOpen(true) }} aria-label={`${decision ? copy.edit : copy.decide}: ${risk.name}`}>{decision ? copy.edit : copy.decide}</button>}
                </div>
            </div>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-11 items-center gap-1.5 text-caption font-semibold text-foreground">
                {copy.optionsFor}<ChevronDown aria-hidden="true" className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </button>
            {open && (
                <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                    <p>{risk.explanation}</p>
                    {risk.impact && <p><span className="font-semibold text-foreground">{copy.cost}: </span>{risk.impact}</p>}
                    <ul className="grid gap-2 sm:grid-cols-2">
                        {risk.options.map((option) => (
                            <li key={option.label} className="pw-subcard p-3">
                                <p className="text-caption">{copy.choices[option.kind].name}</p>
                                <p className="font-semibold text-foreground">{option.label}</p>
                                <p className="mt-1 text-caption leading-relaxed">{option.detail}</p>
                            </li>
                        ))}
                    </ul>
                    {risk.caveats.map((caveat) => <p key={caveat} className="text-caption">{caveat}</p>)}
                </div>
            )}
            {editing && <DecisionForm risk={risk} customerId={customerId} onDone={() => setEditing(false)} />}
        </li>
    )
}

export function RiskPlan({ workspace, customerId, today, profileHref }: { workspace: RiskWorkspace; customerId?: string; /** Athens calendar day, from the server. */ today: string; profileHref?: string }) {
    const { language } = useLanguage()
    const copy = riskToolsCopy[language].plan
    const groups = planGroups(workspace.risks)
    const toDecide = [...groups.open, ...groups.decided, ...groups.finished]
    const decided = toDecide.filter((r) => r.decision).length
    const row = (risk: PlanRisk) => <RiskRow key={risk.id} risk={risk} customerId={customerId} today={today} />
    if (workspace.risks.length === 0) return <p className="pw-card pw-pad text-sm text-muted-foreground">{copy.nothing}</p>
    const section = (id: "open" | "decided", lead: string) => groups[id].length > 0 && (
        <section key={id} aria-labelledby={`plan-${id}`} className="space-y-3">
            <div>
                <h2 id={`plan-${id}`} className="text-body-lg font-semibold text-foreground">{copy[id]} <span className="tabular-nums text-muted-foreground">({groups[id].length})</span></h2>
                <p className="mt-0.5 text-caption text-muted-foreground">{lead}</p>
            </div>
            <ul className="space-y-3">{groups[id].map(row)}</ul>
        </section>
    )
    const folded = (id: "check" | "covered" | "finished", lead: string) => groups[id].length > 0 && (
        <details key={id} className="group space-y-3" open={id === "check" && toDecide.length === 0}>
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-body-lg font-semibold text-foreground">
                {copy[id]} <span className="tabular-nums text-muted-foreground">({groups[id].length})</span>
                <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
            </summary>
            {lead && <p className="text-caption text-muted-foreground">{lead}</p>}
            {id === "check" && profileHref && <Link href={profileHref} className="pw-soft-button mt-3">{copy.answer}</Link>}
            <ul className="mt-3 space-y-3">{groups[id].map(row)}</ul>
        </details>
    )
    return (
        <div className="space-y-6">
            {toDecide.length > 0 && (
                <div className="space-y-2">
                    <p role="status" className="text-sm font-semibold tabular-nums text-foreground">{copy.progress.replace("{decided}", String(decided)).replace("{total}", String(toDecide.length))}</p>
                    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className="h-full rounded-full bg-primary" style={{ width: `${(decided / toDecide.length) * 100}%` }} /></div>
                </div>
            )}
            {toDecide.length > 0 && <SeverityCaveat className="!mt-0 text-foreground" />}
            {section("open", copy.openLead)}
            {section("decided", copy.decidedLead)}
            {folded("check", copy.checkLead)}
            {folded("covered", copy.coveredLead)}
            {folded("finished", "")}
            <div className="max-w-prose space-y-1 text-caption leading-relaxed text-muted-foreground">
                {workspace.notApplicable > 0 && <p>{copy.notApplicable.replace("{count}", String(workspace.notApplicable))}</p>}
                <p>{copy.basis}</p>
            </div>
        </div>
    )
}
