import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { LOSS_EVENTS, type CoverFact, type LossEvent, type PolicyFacts } from "@/lib/risk/policy-facts"
import { cn } from "@/lib/utils"

const PILL = {
    yes: "bg-status-success-tint text-status-success",
    no: "bg-status-warning-tint text-status-warning",
    unstated: "bg-muted text-muted-foreground",
} as const

/** The events a policy says something about, in the loss test's order. */
export const statedEvents = (facts: PolicyFacts, only?: CoverFact["state"]) =>
    LOSS_EVENTS.flatMap((event) => {
        const fact = facts.events[event]
        return fact && (!only || fact.state === only) ? [{ event, fact }] : []
    })

/** Something definite was read, so a list of these events is worth showing. */
export const saysAnything = (facts: PolicyFacts) => statedEvents(facts).some(({ fact }) => fact.state !== "unstated")

function terms(fact: CoverFact, event: LossEvent, language: "el" | "en"): string[] {
    const copy = decisionCopy[language].pays
    const money = (value: number) => formatCurrency(value, language, { decimals: Number.isInteger(value) ? 0 : 2 })
    const cap = fact.unlimited
        ? copy.noLimit
        : event === "workStop"
          ? fact.perMonth === null ? copy.noAmount : copy.perMonth.replace("{amount}", money(fact.perMonth))
          : fact.cap === null ? copy.noAmount : copy.upTo.replace("{amount}", money(fact.cap))
    const d = fact.deductible
    // Nothing was read about it: the state beside the name has said so already.
    if (fact.state === "unstated" && !fact.unlimited && fact.cap === null && fact.perMonth === null && !d) return []
    const percent = d?.percent != null
        ? copy[d.percentOf === "loss" ? "percentOfLoss" : d.percentOf === "sum" ? "percentOfSum" : "percent"].replace("{percent}", formatNumber(d.percent / 100, language, { style: "percent", maximumFractionDigits: 1 }))
        : null
    const excess = percent ?? (d?.amount != null ? money(d.amount) : null)
    return [cap, excess && copy.excess.replace("{amount}", excess)].filter((line): line is string => !!line)
}

/** What one policy states about the events that cost most. Silence is said, never read as «no». */
export function PolicyPays({ facts, language, only }: { facts: PolicyFacts; language: "el" | "en"; only?: CoverFact["state"] }) {
    const copy = decisionCopy[language].pays
    const loss = riskToolsCopy[language].loss
    return (
        <ul className="divide-y divide-border">
            {statedEvents(facts, only).map(({ event, fact }) => (
                <li key={event} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                    <span className="min-w-0 flex-1 basis-44">
                        <span className="block text-sm font-semibold text-foreground">{loss.events_[event].name}</span>
                        {fact.state !== "no" && terms(fact, event, language).length > 0 && <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">{terms(fact, event, language).join(" · ")}</span>}
                        {fact.note && <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">{loss.notes[fact.note]}</span>}
                    </span>
                    {!only && <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-caption font-semibold", PILL[fact.state])}>{copy.states[fact.state]}</span>}
                </li>
            ))}
        </ul>
    )
}
