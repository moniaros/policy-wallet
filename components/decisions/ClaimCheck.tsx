"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, Calculator, ChevronRight, ClipboardCheck, ListChecks } from "lucide-react"
import { removeClaimDecision, saveClaimDecision } from "@/app/(protected)/wallet/decision-actions"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { useLanguage } from "@/contexts/LanguageContext"
import { checkClaim, claimVerdict, factFor, statedExcess } from "@/lib/decisions/claim-check"
import type { ClaimPolicy, SavedClaimCheck } from "@/lib/decisions/load"
import { CLAIM_CHOICES, CLAIM_EVENTS, type ClaimChoice, type ClaimEvent } from "@/lib/decisions/records"
import { formatDate, formatNumber } from "@/lib/i18n/format"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { AmountField, ChoiceCards, DueAndNote, Label, SelectField, useMoney, useSave } from "./fields"

const YEARS = [1, 2, 3, 5] as const
const yearsLabel = (years: number, language: "el" | "en") => {
    const { yearOne, yearMany } = decisionCopy[language].claim
    return years === 1 ? yearOne : yearMany.replace("{count}", String(years))
}

/** What a policy can be asked about: the events it speaks of, and «something else». */
const eventsOf = (policy: ClaimPolicy): ClaimEvent[] => CLAIM_EVENTS.filter((event) => event === "other" || factFor(event, policy.facts))

export function ClaimCheck({ policies, saved, today, chosen }: { policies: ClaimPolicy[]; saved: SavedClaimCheck[]; /** Athens calendar day. */ today: string; chosen?: string }) {
    const { language } = useLanguage()
    const { claim: copy, form } = decisionCopy[language]
    const router = useRouter()
    const { money, range } = useMoney()
    const { busy, run } = useSave()
    const [policyId, setPolicyId] = useState(policies.find((p) => p.id === chosen)?.id ?? policies[0]?.id ?? "")
    const policy = policies.find((p) => p.id === policyId)
    const [picked, setPicked] = useState<ClaimEvent | null>(null)
    const events = policy ? eventsOf(policy) : []
    const event = picked && events.includes(picked) ? picked : (events[0] ?? "other")
    const [damage, setDamage] = useState<number | null>(null)
    /** Undefined: not touched, so the policy's own excess stands. */
    const [typedExcess, setTypedExcess] = useState<number | null | undefined>(undefined)
    const [rise, setRise] = useState<number | null>(null)
    const [years, setYears] = useState<string>("3")
    const [choice, setChoice] = useState<ClaimChoice | null>(null)
    const [date, setDate] = useState(today)
    const [due, setDue] = useState("")
    const [note, setNote] = useState("")

    const fact = policy ? factFor(event, policy.facts) : null
    const stated = statedExcess(fact, damage ?? 0)
    const excess = typedExcess === undefined ? stated : typedExcess
    const percent = fact?.deductible?.percent ?? null
    const share = (value: number) => formatNumber(value / 100, language, { style: "percent", maximumFractionDigits: 1 })
    const reading = damage ? checkClaim(fact, { damage, excess, rise, years: Number(years) }) : null
    const verdict = reading && claimVerdict(reading)
    const gain = reading?.gain
    const lead = verdict === "claimAhead" ? money(gain!.min) : verdict === "selfAhead" ? money(Math.abs(gain!.max)) : ""

    const save = () => {
        if (!damage || !choice || !policy) return
        run(() => saveClaimDecision({
            policyId: policy.id,
            decision: { event, date, damage, excess, rise, years: Number(years), choice, due: due || null, note, done: false },
        }), () => { setDamage(null); setTypedExcess(undefined); setRise(null); setChoice(null); setDue(""); setNote(""); router.refresh() })
    }
    const toggle = (row: SavedClaimCheck) => {
        const { id, policyId: rowPolicy, title: _title, ...details } = row
        run(() => saveClaimDecision({ policyId: rowPolicy, checkId: id, decision: { ...details, done: !row.done } }), () => router.refresh())
    }

    return (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
            <div className="min-w-0 space-y-4">
                {policy ? (
                    <>
                        <section className="pw-card pw-pad space-y-4" aria-labelledby="claim-sum">
                            <CardHead icon={Calculator} title={copy.inputs} id="claim-sum" />
                            <div className="grid gap-4 sm:grid-cols-2">
                                <SelectField label={copy.policy} value={policyId} onChange={(id) => { setPolicyId(id); setPicked(null); setTypedExcess(undefined) }} options={policies.map((p) => ({ value: p.id, label: p.title }))} />
                                <SelectField label={copy.what} value={event} onChange={(value) => { setPicked(value); setTypedExcess(undefined) }} options={events.map((value) => ({ value, label: copy.events[value] }))} />
                                <AmountField label={copy.damage} value={damage} onChange={setDamage} hint={copy.damageHelp} />
                                <AmountField label={copy.excess} value={excess} onChange={setTypedExcess}
                                    hint={stated !== null ? copy.excessFrom : percent !== null ? copy.excessPercent.replace("{percent}", share(percent)) : copy.excessUnknown} />
                                <AmountField label={copy.rise} value={rise} onChange={setRise} hint={copy.riseHelp} />
                                <SelectField label={copy.years} value={years} onChange={setYears} options={YEARS.map((n) => ({ value: String(n), label: yearsLabel(n, language) }))} />
                            </div>
                            <div className="border-t border-border pt-4" aria-live="polite">
                                <h3 className="sr-only">{copy.result}</h3>
                                {!reading || !verdict ? <p className="text-sm text-muted-foreground">{copy.fill}</p> : (
                                    <>
                                        <p className="text-body-lg font-semibold leading-snug text-foreground" data-verdict={verdict}>{copy.verdicts[verdict].name.replace("{amount}", lead)}</p>
                                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.verdicts[verdict].lead}</p>
                                        <dl className="mt-3 divide-y divide-border">
                                            {[
                                                [copy.pays, range(reading.pays)],
                                                [copy.keeps, range(reading.keeps)],
                                                [copy.riseTotal, reading.riseTotal === null ? "—" : money(reading.riseTotal)],
                                            ].map(([name, value]) => (
                                                <div key={name} className="flex min-h-11 items-center justify-between gap-3 py-2">
                                                    <dt className="text-sm text-foreground">{name}</dt>
                                                    <dd className="text-right text-sm font-semibold tabular-nums text-foreground">{value}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                        <ul className="mt-2 space-y-1 text-sm leading-relaxed text-muted-foreground">
                                            {fact && <li>{copy.states[reading.state]}.</li>}
                                            {fact?.note === "contentsOnly" && <li>{copy.contents}</li>}
                                            {reading.overLimit && <li>{copy.limit}</li>}
                                            {!!fact?.coinsurance && <li>{copy.coinsurance.replace("{percent}", share(fact.coinsurance))}</li>}
                                            {reading.evenRise > 0 && verdict !== "excessUnknown" && <li className="text-foreground">{copy.evenRise.replace("{amount}", money(Math.round(reading.evenRise))).replace("{years}", yearsLabel(Number(years), language))}</li>}
                                        </ul>
                                        <p className="mt-3 text-caption leading-relaxed text-muted-foreground">{copy.basis}</p>
                                    </>
                                )}
                            </div>
                        </section>
                        {reading && (
                            <section className="pw-card pw-pad" aria-labelledby="claim-decide">
                                <CardHead icon={ClipboardCheck} title={copy.decide} id="claim-decide" />
                                <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
                                    <ChoiceCards legend={copy.decide} value={choice} onChange={setChoice} options={CLAIM_CHOICES.map((value) => ({ value, ...copy.choices[value] }))} />
                                    <div className="sm:max-w-xs">
                                        <Label htmlFor="claim-date">{copy.date}</Label>
                                        <input id="claim-date" type="date" required max={today} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
                                    </div>
                                    <DueAndNote due={due} note={note} today={today} onDue={setDue} onNote={setNote} />
                                    <button type="submit" className="pw-primary-button" disabled={busy || !choice} aria-busy={busy}>{busy ? form.saving : form.save}</button>
                                </form>
                            </section>
                        )}
                    </>
                ) : (
                    <section className="pw-card pw-pad">
                        <h2 className="text-body font-semibold text-foreground">{copy.noPolicies}</h2>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.noPoliciesLead}</p>
                        <Link href="/wallet/add" className="pw-primary-button mt-4">{copy.addPolicy}</Link>
                    </section>
                )}
                {saved.length > 0 && (
                    <section className="pw-card pw-pad" aria-labelledby="claim-saved">
                        <CardHead icon={ListChecks} title={copy.saved} id="claim-saved" />
                        <p className="mt-2 text-sm text-muted-foreground">{copy.savedLead}</p>
                        <ul className="mt-2 divide-y divide-border">
                            {saved.map((row) => (
                                <li key={row.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                                    <div className="min-w-0 flex-1 basis-52">
                                        <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{copy.events[row.event]} · {money(row.damage)}</p>
                                        <p className="mt-0.5 text-caption text-muted-foreground [overflow-wrap:anywhere]">{row.title} · {formatDate(row.date, language)}</p>
                                        <p className="mt-1 text-sm text-foreground">
                                            {copy.choices[row.choice].name}
                                            {row.done ? ` · ${copy.finished}` : row.due ? ` · ${row.due < today ? copy.overdue : copy.dueOn.replace("{date}", formatDate(row.due, language))}` : ""}
                                        </p>
                                        {row.note && <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{row.note}</p>}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button type="button" disabled={busy} className="pw-soft-button" onClick={() => toggle(row)}>{row.done ? copy.reopen : copy.done}</button>
                                        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline" aria-label={`${copy.remove}: ${copy.events[row.event]}, ${money(row.damage)}`} onClick={() => run(() => removeClaimDecision({ checkId: row.id }), () => router.refresh())}>{copy.remove}</button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
            <section className="pw-card pw-pad min-w-0" aria-labelledby="claim-always">
                <CardHead icon={AlertTriangle} title={copy.always} id="claim-always" />
                <ul className="mt-3 space-y-3 text-sm leading-relaxed text-foreground">
                    <li>{copy.alwaysThird}</li>
                    {policy && (policy.deadlines.length > 0
                        ? policy.deadlines.map((deadline) => <li key={deadline}>{copy.alwaysTime.replace("{deadline}", deadline)}</li>)
                        : <li>{copy.alwaysNoTime}</li>)}
                    <li>{copy.alwaysLater}</li>
                </ul>
                <Link href="/incident" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-mint">
                    {copy.steps}<ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
            </section>
        </div>
    )
}
