"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ClipboardCheck, Plus, Scale, X } from "lucide-react"
import { saveRenewalDecision } from "@/app/(protected)/wallet/decision-actions"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { useLanguage } from "@/contexts/LanguageContext"
import type { RenewalPage } from "@/lib/decisions/load"
import { COVER_READINGS, MAX_OFFERS, RENEWAL_CHOICES, type Offer, type RenewalChoice } from "@/lib/decisions/records"
import { lowest, readOffer, readTerms, type Terms } from "@/lib/decisions/renewal-offer"
import { formatNumber } from "@/lib/i18n/format"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { AmountField, ChoiceCards, DueAndNote, Label, SelectField, useMoney, useSave } from "./fields"

const EMPTY: Offer = { name: "", premium: null, excess: null, limit: null, cover: "unknown" }

export function RenewalDecider({ page, today }: { page: Pick<RenewalPage, "policy" | "current" | "decision" | "notice">; /** Athens calendar day, from the server. */ today: string }) {
    const { policy, decision, notice } = page
    const { language } = useLanguage()
    const { renewal: copy, form } = decisionCopy[language]
    const router = useRouter()
    const { money } = useMoney(policy.currency)
    const { busy, run } = useSave()
    // A saved null means «as the policy states», so a later reading of the document is picked up.
    const [current, setCurrent] = useState<Terms>({
        premium: decision?.current.premium ?? page.current.premium,
        excess: decision?.current.excess ?? page.current.excess,
        limit: decision?.current.limit ?? page.current.limit,
    })
    const [offers, setOffers] = useState<Offer[]>(decision?.offers.length ? decision.offers : [notice ?? EMPTY])
    const [choice, setChoice] = useState<RenewalChoice | null>(decision?.choice ?? null)
    const [due, setDue] = useState(decision?.due ?? "")
    const [note, setNote] = useState(decision?.note ?? "")

    const change = (index: number, value: Partial<Offer>) => setOffers((all) => all.map((offer, i) => (i === index ? { ...offer, ...value } : offer)))
    const label = (offer: Offer, index: number) => offer.name.trim() || copy.offer.replace("{n}", String(index + 1))
    const filled = offers.map((offer, index) => ({ offer, index })).filter(({ offer }) => offer.premium !== null || offer.excess !== null || offer.limit !== null)
    const options = [
        { key: "today", name: copy.today, ...readTerms(current) },
        ...filled.map(({ offer, index }) => ({ key: String(index), name: label(offer, index), ...readTerms(offer) })),
    ]
    const cheapest = { quiet: lowest(options.map((o) => o.quiet)), oneLoss: lowest(options.map((o) => o.oneLoss)) }

    const save = (chosen: RenewalChoice | null) => run(() => saveRenewalDecision({
        policyId: policy.id,
        decision: {
            end: policy.end,
            choice: chosen,
            offers: offers.filter((offer) => offer.name.trim() || offer.premium !== null || offer.excess !== null || offer.limit !== null),
            current: {
                premium: current.premium === page.current.premium ? null : current.premium,
                excess: current.excess === page.current.excess ? null : current.excess,
                limit: current.limit === page.current.limit ? null : current.limit,
            },
            due: due || null,
            note,
        },
    }), () => router.refresh())

    const remarks = (offer: Offer) => {
        const reading = readOffer(current, offer)
        const change = reading.premiumChange
        return [
            change === null ? null : change === 0 ? copy.same : (change > 0 ? copy.dearer : copy.cheaper).replace("{amount}", money(Math.abs(change))),
            // Under one term the numbers in the table already say it.
            reading.evens && reading.evens.terms > 1
                ? copy[reading.evens.direction].replace("{saves}", money(reading.evens.saves)).replace("{risks}", money(reading.evens.risks)).replace("{terms}", formatNumber(reading.evens.terms, language, { maximumFractionDigits: 1 }))
                : null,
            reading.limitChange ? (reading.limitChange < 0 ? copy.limitLess : copy.limitMore).replace("{amount}", money(Math.abs(reading.limitChange))) : null,
            reading.cover === "less" ? copy.coverLess : reading.cover === "unknown" ? copy.coverUnknown : null,
        ].filter((line): line is string => !!line)
    }

    const cost = (kind: "quiet" | "oneLoss", index: number) => {
        const value = options[index][kind]
        const best = cheapest[kind] === index
        return (
            <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                {best && <span className="rounded-full bg-status-success-tint px-2 py-0.5 text-caption font-semibold text-status-success">{copy.lowest}</span>}
                {value === null
                    ? <span className="text-caption text-muted-foreground">{options[index].quiet === null ? copy.needPremium : copy.needExcess}</span>
                    : <span className="text-sm font-semibold tabular-nums text-foreground">{money(value)}</span>}
            </span>
        )
    }

    return (
        <>
            <section className="pw-card pw-pad" aria-labelledby="renewal-compare">
                <CardHead icon={Scale} title={copy.compare} id="renewal-compare" />
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.compareLead}</p>

                <div className="mt-4 space-y-5">
                    <fieldset>
                        <legend className="text-sm font-semibold text-foreground">{copy.today}</legend>
                        <p className="mb-2 text-caption text-muted-foreground">{copy.todayLead}</p>
                        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                            <AmountField label={copy.premium} currency={policy.currency} value={current.premium} onChange={(premium) => setCurrent({ ...current, premium })} />
                            <AmountField label={copy.excess} currency={policy.currency} value={current.excess} onChange={(excess) => setCurrent({ ...current, excess })} />
                            <AmountField label={copy.limit} currency={policy.currency} value={current.limit} onChange={(limit) => setCurrent({ ...current, limit })} />
                        </div>
                        <p className="mt-1 text-caption text-muted-foreground">{copy.excess}: {copy.excessHelp}</p>
                    </fieldset>
                    {offers.map((offer, index) => (
                        <fieldset key={index} className="border-t border-border pt-4">
                            <legend className="sr-only">{copy.offer.replace("{n}", String(index + 1))}</legend>
                            <div className="flex items-end justify-between gap-3">
                                <div className="min-w-0 flex-1 sm:max-w-xs">
                                    <Label htmlFor={`offer-${index}`}>{copy.offer.replace("{n}", String(index + 1))} · {copy.name}</Label>
                                    <input id={`offer-${index}`} maxLength={80} autoComplete="off" placeholder={copy.namePlaceholder} className="pw-input pw-input-sm w-full text-base sm:text-sm" value={offer.name} onChange={(event) => change(index, { name: event.target.value })} />
                                </div>
                                {offers.length > 1 && (
                                    <button type="button" onClick={() => setOffers((all) => all.filter((_, i) => i !== index))} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline" aria-label={`${copy.remove}: ${label(offer, index)}`}>
                                        <X className="h-4 w-4" aria-hidden="true" />{copy.remove}
                                    </button>
                                )}
                            </div>
                            <div className="mt-3 grid grid-cols-2 items-end gap-3">
                                <AmountField label={copy.premium} currency={policy.currency} value={offer.premium} onChange={(premium) => change(index, { premium })} />
                                <AmountField label={copy.excess} currency={policy.currency} value={offer.excess} onChange={(excess) => change(index, { excess })} />
                                <AmountField label={copy.limit} currency={policy.currency} value={offer.limit} onChange={(limit) => change(index, { limit })} />
                                <div className="col-span-2 sm:col-span-1"><SelectField label={copy.cover} value={offer.cover} onChange={(cover) => change(index, { cover })} options={COVER_READINGS.map((value) => ({ value, label: copy.covers[value] }))} /></div>
                            </div>
                            {notice && !decision && index === 0 && <p className="mt-2 text-caption text-muted-foreground">{copy.fromNotice}</p>}
                        </fieldset>
                    ))}
                    {offers.length < MAX_OFFERS && (
                        <button type="button" onClick={() => setOffers((all) => [...all, EMPTY])} className="pw-soft-button">
                            <Plus className="h-4 w-4" aria-hidden="true" />{copy.add}
                        </button>
                    )}
                </div>

                {filled.length > 0 && (
                    <div className="mt-5 border-t border-border pt-4" aria-live="polite">
                        {(["quiet", "oneLoss"] as const).map((kind) => (
                            <div key={kind} className="mb-4">
                                <h3 className="text-sm font-semibold text-foreground">{copy[kind]}</h3>
                                <p className="text-caption text-muted-foreground">{kind === "quiet" ? copy.quietLead : copy.oneLossLead}</p>
                                <ul className="mt-1 divide-y divide-border">
                                    {options.map((option, index) => (
                                        <li key={option.key} className="flex min-h-11 items-center justify-between gap-3 py-2">
                                            <span className="min-w-0 text-sm text-foreground [overflow-wrap:anywhere]">{option.name}</span>
                                            {cost(kind, index)}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                        <ul className="space-y-3">
                            {filled.map(({ offer, index }) => (
                                <li key={index} className="pw-subcard p-3">
                                    <p className="text-sm font-semibold text-foreground">{label(offer, index)}</p>
                                    {remarks(offer).map((line) => <p key={line} className="mt-1 text-sm leading-relaxed text-muted-foreground">{line}</p>)}
                                </li>
                            ))}
                        </ul>
                        <p className="mt-3 text-caption leading-relaxed text-muted-foreground">{copy.basis}</p>
                    </div>
                )}
            </section>

            <section className="pw-card pw-pad" aria-labelledby="renewal-decide">
                <CardHead icon={ClipboardCheck} title={copy.decide} id="renewal-decide" />
                <p className="mb-4 mt-2 text-sm leading-relaxed text-muted-foreground">{copy.decideLead}</p>
                <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save(choice) }}>
                    <ChoiceCards legend={copy.decide} value={choice} onChange={setChoice} options={RENEWAL_CHOICES.map((value) => ({ value, ...copy.choices[value] }))} />
                    {choice === "stop" && <p className="rounded-xl bg-status-warning-tint p-3 text-sm text-status-warning">{policy.line === "motor" ? copy.stopCar : copy.stopOther}</p>}
                    {choice === "switch" && <p className="pw-subcard p-3 text-sm text-foreground">{copy.switchNote}</p>}
                    <DueAndNote due={due} note={note} today={today} onDue={setDue} onNote={setNote} />
                    <div className="flex flex-wrap gap-2">
                        <button type="submit" className="pw-primary-button" disabled={busy} aria-busy={busy}>{busy ? form.saving : form.save}</button>
                        {decision?.choice && (
                            <button type="button" className="pw-soft-button" disabled={busy} onClick={() => { setChoice(null); save(null) }}>{copy.clear}</button>
                        )}
                    </div>
                </form>
            </section>
        </>
    )
}
