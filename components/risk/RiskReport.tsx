"use client"

import Link from "next/link"
import { Printer } from "lucide-react"
import { SeverityCaveat } from "@/components/gaps/SeverityCaveat"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { reportResults } from "@/lib/risk/loss-view"
import type { RiskWorkspace } from "@/lib/risk/workspace"
import { useRange } from "./LossTest"
import { planGroups, useSeverityLabel } from "./RiskPlan"

/** One client's risks on paper: the facts used, what an event would cost, and who does what by when. */
export function RiskReport({ workspace, name, brand, prepared, backHref, forAdvisor }: {
    workspace: RiskWorkspace; name: string; prepared: string; backHref: string; forAdvisor: boolean
    brand: { agency: string; contact: string; logo: string | null } | null
}) {
    const { language } = useLanguage()
    const all = riskToolsCopy[language]
    const { report: copy, loss, plan } = all
    const range = useRange()
    const severity = useSeverityLabel()
    const money = (value: number | null) => (value === null ? copy.unknown : formatCurrency(value, language))
    const results = reportResults(workspace)
    const household = workspace.figures ?? workspace.household
    const groups = planGroups(workspace.risks)
    const risks = [...groups.decided, ...groups.open, ...groups.finished]
    const people = forAdvisor ? plan.people : plan.peopleOwn
    const notes = [...new Set(results.flatMap(({ result }) => result.payments.flatMap((p) => p.notes)))]
    return (
        <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
            <style>{`@media print {
                @page { margin: 16mm }
                body:has(#risk-sheet) *:not(:has(#risk-sheet)):not(#risk-sheet):not(#risk-sheet *) { display:none!important }
                body:has(#risk-sheet), body *:has(#risk-sheet) { display:block!important; height:auto!important; min-height:0!important; overflow:visible!important; padding:0!important; margin:0!important; transform:none!important; background:#fff!important }
                #risk-sheet { box-shadow:none; padding:0; border:0; print-color-adjust:exact }
                #risk-sheet tr, #risk-sheet li { break-inside:avoid }
                #risk-sheet h2 { break-after:avoid }
            }`}</style>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href={backHref} className="pw-soft-button">{copy.back}</Link>
                <button type="button" className="pw-primary-button" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden="true" />{copy.print}</button>
            </div>
            <p className="text-caption text-muted-foreground">{copy.check}</p>
            <article id="risk-sheet" lang={language} className="space-y-6 rounded-xl border border-border bg-white p-5 text-sm leading-relaxed text-slate-900 [overflow-wrap:anywhere] sm:p-8">
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-4">
                    <div>
                        <h1 className="text-h3 font-semibold">{copy.title}</h1>
                        <p>{copy.for}: {name}</p>
                        <p>{copy.date}: {formatDate(prepared, language)}</p>
                    </div>
                    {brand && <div className="text-right">
                        {brand.logo && <img alt="" referrerPolicy="no-referrer" className="ml-auto max-h-14 max-w-40 object-contain" src={brand.logo} />}
                        <p className="font-semibold">{brand.agency}</p>
                        {brand.contact && <p>{brand.contact}</p>}
                    </div>}
                </header>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold">{copy.tests}</h2>
                    {results.length === 0 ? <p>{copy.testsEmpty}</p> : (
                        <div className="overflow-x-auto print:overflow-visible" tabIndex={0} role="group" aria-label={copy.tests}><table className="w-full min-w-[34rem] border-collapse text-left text-caption print:min-w-0 [&_td]:whitespace-nowrap">
                            <thead><tr className="border-b border-slate-300">
                                <th scope="col" className="py-2 pr-2 font-semibold">{copy.event}</th>
                                {[copy.cost, copy.paid, copy.savings, copy.left].map((h) => <th key={h} scope="col" className="py-2 pl-2 text-right font-semibold">{h}</th>)}
                            </tr></thead>
                            <tbody>{results.map(({ subject, result }) => (
                                <tr key={subject.key} className="border-b border-slate-200 align-top">
                                    <th scope="row" className="py-2 pr-2 font-normal"><span className="font-semibold">{loss.events_[subject.event].name}</span>
                                        {subject.choices.length > 1 && <span className="block text-slate-600 dark:text-slate-600">{subject.policies[0]?.title}</span>}</th>
                                    <td className="py-2 pl-2 text-right tabular-nums">{money(result.loss)}</td>
                                    <td className="py-2 pl-2 text-right tabular-nums">{range(result.paid)}</td>
                                    <td className="py-2 pl-2 text-right tabular-nums">{result.savingsKnown ? money(result.savings) : copy.unknown}</td>
                                    <td className="py-2 pl-2 text-right font-semibold tabular-nums">{range(result.left)}</td>
                                </tr>
                            ))}</tbody>
                        </table></div>
                    )}
                    {notes.length > 0 && <div className="pt-1"><p className="text-caption font-semibold">{copy.assumptions}</p>
                        <ul className="list-disc space-y-0.5 pl-5 text-caption">{notes.map((note) => <li key={note}>{loss.notes[note]}</li>)}</ul></div>}
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold">{copy.risks}</h2>
                    {risks.length === 0 ? <p>{plan.nothing}</p> : <ul className="space-y-3">{risks.map((risk) => (
                        <li key={risk.id} className="border-b border-slate-200 pb-3">
                            <p className="font-semibold">{risk.name}</p>
                            <p className="text-caption">{severity(risk.priority)} · {plan.status[risk.status]}</p>
                            {risk.impact && <p className="mt-1">{risk.impact}</p>}
                            <p className="mt-1"><span className="font-semibold">{copy.decision}: </span>
                                {risk.decision
                                    ? [plan.choices[risk.decision.choice].name, people[risk.decision.who], risk.decision.done ? copy.done : risk.decision.due ? `${copy.due} ${formatDate(risk.decision.due, language)}` : null].filter(Boolean).join(" · ")
                                    : copy.noDecision}</p>
                            {risk.decision?.note && <p>{risk.decision.note}</p>}
                        </li>
                    ))}</ul>}
                    <SeverityCaveat className="text-slate-600 dark:text-slate-600" />
                    {groups.check.length > 0 && <p>{plan.check}: {groups.check.map((r) => r.name).join(", ")}</p>}
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold">{copy.facts}</h2>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                        {(["income", "savings", "mortgage", "loans"] as const).map((key) => <div key={key}><dt className="text-caption text-slate-600 dark:text-slate-600">{loss[key]}</dt><dd className="tabular-nums">{money(household[key])}</dd></div>)}
                    </dl>
                    <p><span className="font-semibold">{copy.policies}: </span>{workspace.policies.length > 0 ? workspace.policies.map((p) => p.title).join(", ") : copy.noPolicies}</p>
                </section>
                <footer className="border-t border-slate-300 pt-3 text-caption text-slate-600 dark:text-slate-600">{copy.footer}</footer>
            </article>
        </div>
    )
}
