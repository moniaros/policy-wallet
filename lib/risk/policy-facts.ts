import { branchFamilyId, normalizeBranch } from "@/lib/insurance/taxonomy"
import type { AcordData } from "@/lib/schemas/acord-data"
import { foldText } from "@/lib/text/fold"
import { isOutsideCover } from "@/lib/wallet/coverage-terms"

/**
 * What a policy document states about one kind of loss.
 *
 * Three states, because silence is not an answer: `unstated` means the reading
 * found nothing either way. It must never be shown as «not covered», and it must
 * never be counted as money that will arrive.
 *
 * Pure: no database, no clock. The loss test and the area view both read a policy
 * through this file, so they cannot tell a client two different things.
 */

export const PERILS = ["earthquake", "flood", "fire"] as const
export type Peril = (typeof PERILS)[number]
export const LOSS_EVENTS = [...PERILS, "car", "death", "workStop", "hospital", "liability", "cyber", "business"] as const
export type LossEvent = (typeof LOSS_EVENTS)[number]
export type CoverState = "yes" | "no" | "unstated"

export interface FactDeductible {
    amount: number | null
    percent: number | null
    /** What the percentage is of. Null: the document does not say, or says something else. */
    percentOf: "sum" | "loss" | null
    minimum: number | null
    maximum: number | null
}

export interface CoverFact {
    state: CoverState
    /** The most this policy states it pays for the event, in euros. */
    cap: number | null
    /** The document says the cover has no upper limit. */
    unlimited: boolean
    /** A monthly benefit, for loss of income. */
    perMonth: number | null
    waitingDays: number | null
    /** Percent of the recognised cost the insured person carries. */
    coinsurance: number | null
    deductible: FactDeductible | null
    note: "accidentOnly" | "contentsOnly" | "otherCurrency" | null
}

export interface PolicyFacts {
    family: string
    /** Sum insured and rebuilding cost of a building, as the document states them. */
    insuredValue: number | null
    rebuildCost: number | null
    /** The vehicle's value, as the document states it. */
    vehicleValue: number | null
    events: Partial<Record<LossEvent, CoverFact>>
}

type Term = NonNullable<AcordData["coverages"]>[number]

/** Folded: no accents, lower case, final sigma as sigma. */
const NAMES: Record<LossEvent, RegExp> = {
    earthquake: /σεισμ|earthquake|quake/,
    flood: /πλημμυρ|\bflood/,
    fire: /πυρκαγ|πυροσ|φωτια|\bfire\b/,
    car: /ιδιεσ ζημι|ιδιων ζημι|μικτη|own.damage|collision|comprehensive/,
    death: /θανατ|ζωησ|death|life/,
    workStop: /απωλεια εισοδ|προστασια εισοδ|ανικανοτητ|ημερησι|μηνιαι|income|disabilit|incapacit/,
    hospital: /νοσοκομ|νοσηλ|hospital/,
    liability: /αστικη.{0,3}ευθυνη|αστικησ ευθυνησ|ευθυνη προσ τριτ|liabilit|third.part/,
    cyber: /κυβερνο|ηλεκτρονικη απατη|cyber|online fraud/,
    business: /διακοπη εργασι|απωλεια κερδ|business interruption|loss of (profit|income)/,
}
/** «Πυρκαγιά (εκτός σεισμού)» names earthquake without covering it. */
const NEGATED = /εκτοσ|εξαιρ|χωρισ|exclud|except|without/

const positive = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null
const firstPositive = (...values: unknown[]) => values.map(positive).find((v) => v !== null) ?? null

function termState(terms: Term[]): CoverState {
    const states = new Set(terms.map((t) => (isOutsideCover(t) ? "no" : NEGATED.test(foldText(t.name)) ? "unstated" : "yes")))
    // A flood cover taken for the building and refused for the contents is a question, not an answer.
    if (states.has("yes") && states.has("no")) return "unstated"
    return states.has("yes") ? "yes" : states.has("no") ? "no" : "unstated"
}

function settle(flags: unknown[], terms: Term[]): CoverState {
    const states = new Set<CoverState>(flags.flatMap((f) => (f === true ? ["yes" as const] : f === false ? ["no" as const] : [])))
    const fromTerms = termState(terms)
    if (fromTerms !== "unstated") states.add(fromTerms)
    return states.size === 1 ? [...states][0] : "unstated"
}

function readDeductible(terms: Term[]): FactDeductible | null {
    for (const term of terms) {
        for (const d of term.deductibles ?? []) {
            const amount = positive(d.amount)
            const percent = positive(d.percent)
            if (amount === null && percent === null) continue
            const base = foldText(d.percentOf ?? "")
            return {
                amount,
                percent,
                percentOf: /κεφαλαι|ασφαλιζ|sum insured|insured (value|sum|amount)/.test(base) ? "sum"
                    : /ζημι|αποζημι|loss|damage|claim/.test(base) ? "loss" : null,
                minimum: positive(d.minimum),
                maximum: positive(d.maximum),
            }
        }
    }
    return null
}

/** The largest cap that is about one event or the whole period; a per-person or per-item cap is not the policy's cap. */
function termCap(terms: Term[]) {
    const caps = terms.flatMap((t) => t.limits ?? []).filter((l) => ["per_event", "per_claim", "per_period_aggregate", "annual"].includes(l.basis))
    return {
        cap: caps.reduce<number | null>((most, l) => Math.max(most ?? 0, positive(l.amount) ?? 0) || null, null),
        unlimited: caps.some((l) => l.unlimited === true),
    }
}

function monthly(terms: Term[]): number | null {
    for (const limit of terms.flatMap((t) => t.limits ?? [])) {
        const amount = positive(limit.amount)
        if (amount === null) continue
        if (limit.basis === "monthly") return amount
        if (limit.basis === "daily") return amount * 30
    }
    return null
}

/** Reads a stored policy. Missing or odd data yields «unstated», never a guess. */
export function policyFacts(policy: { lineOfBusiness: string | null; acordData?: unknown }): PolicyFacts {
    const data = (policy.acordData && typeof policy.acordData === "object" ? policy.acordData : {}) as Partial<AcordData>
    const line = normalizeBranch(policy.lineOfBusiness).id
    const family = branchFamilyId(policy.lineOfBusiness)
    const property = data.property ?? {}
    const home = data.home ?? {}
    const vehicle = data.vehicle ?? {}
    const all = Array.isArray(data.coverages) ? data.coverages.filter((t) => typeof t?.name === "string") : []
    const matching = (event: LossEvent) => all.filter((t) => NAMES[event].test(foldText(t.name)))
    const foreign = !!data.policy?.currency && data.policy.currency.toUpperCase() !== "EUR"
    const euros = (value: number | null) => (foreign ? null : value)
    const sumInsured = positive(data.policy?.sumInsured)

    const fact = (event: LossEvent, state: CoverState, extra: Partial<CoverFact> = {}): CoverFact => {
        const terms = matching(event).filter((t) => !isOutsideCover(t))
        const own = termCap(terms)
        const merged: CoverFact = {
            state,
            cap: own.cap,
            unlimited: own.unlimited,
            perMonth: null,
            waitingDays: terms.map((t) => positive(t.waitingPeriodDays)).find((d) => d !== null) ?? null,
            coinsurance: terms.map((t) => positive(t.coinsurancePercent)).find((p) => p !== null) ?? null,
            deductible: readDeductible(terms),
            note: null,
            ...extra,
        }
        return foreign ? { ...merged, cap: null, perMonth: null, deductible: null, note: "otherCurrency" } : merged
    }

    const insuredValue = euros(firstPositive(property.insuredValue, home.insuredValue, sumInsured))
    const facts: PolicyFacts = {
        family,
        insuredValue: null,
        rebuildCost: null,
        vehicleValue: null,
        events: {},
    }

    if (family === "home" || line === "business_property") {
        facts.insuredValue = insuredValue
        facts.rebuildCost = euros(firstPositive(property.estimatedRebuildCost, property.replacementValue, home.replacementValue))
        const contentsOnly = line === "renters" || /^\s*(contents.?only|μονο (το )?περιεχομενο|περιεχομενο)\s*$/.test(foldText(property.contentsVsStructure ?? home.contentsVsStructure ?? ""))
        for (const peril of PERILS) {
            const flags = [property[`${peril}CoverageIncluded`], home.catastropheCoverage?.[peril]]
            const cap = termCap(matching(peril).filter((t) => !isOutsideCover(t))).cap
            const state = settle(flags, matching(peril))
            facts.events[peril] = fact(peril, state, { cap: cap ?? insuredValue, note: contentsOnly ? "contentsOnly" : null })
        }
    }
    if (family === "motor") {
        facts.vehicleValue = euros(firstPositive(vehicle.estimatedMarketValue, vehicle.insuredValue))
        const base = fact("car", settle([vehicle.ownVehicleDamage], matching("car")))
        const flat = positive(vehicle.deductible)
        facts.events.car = {
            ...base,
            cap: base.cap ?? euros(positive(vehicle.insuredValue)),
            deductible: base.deductible ?? (flat && !foreign ? { amount: flat, percent: null, percentOf: null, minimum: null, maximum: null } : null),
        }
    }
    if (line === "life" || line === "group_life") {
        const benefit = positive(data.lifeAndInvestment?.deathBenefit) ?? termCap(matching("death")).cap ?? sumInsured
        facts.events.death = fact("death", benefit ? "yes" : termState(matching("death")), { cap: euros(benefit) })
    }
    if (line === "personal_accident") {
        facts.events.death = fact("death", "unstated", { cap: euros(termCap(matching("death")).cap ?? sumInsured), note: foreign ? "otherCurrency" : "accidentOnly" })
    }
    if (["income_protection", "disability", "personal_accident"].includes(line) || matching("workStop").length > 0 && ["life", "health", "group_life", "group_health"].includes(line)) {
        const perMonth = monthly(matching("workStop"))
        const state = line === "personal_accident" && termState(matching("workStop")) === "yes" ? "unstated" : perMonth ? "yes" : termState(matching("workStop"))
        facts.events.workStop = fact("workStop", state, { perMonth: euros(perMonth), note: foreign ? "otherCurrency" : line === "personal_accident" ? "accidentOnly" : null })
    }
    if (line === "health" || line === "group_health") {
        const limit = positive(data.health?.annualLimit)
        const base = fact("hospital", limit ? settle([true], matching("hospital")) : termState(matching("hospital")))
        const flat = positive(data.health?.deductiblePerClaim)
        facts.events.hospital = {
            ...base,
            cap: euros(limit) ?? base.cap,
            deductible: base.deductible ?? (flat && !foreign ? { amount: flat, percent: null, percentOf: null, minimum: null, maximum: null } : null),
        }
    }
    if (line === "liability" || family === "home") {
        const terms = matching("liability")
        if (line === "liability" || terms.length > 0) facts.events.liability = fact("liability", termState(terms), line === "liability" ? { cap: termCap(terms).cap ?? euros(sumInsured) } : {})
    }
    if (line === "cyber") facts.events.cyber = fact("cyber", termState(matching("cyber")), { cap: termCap(matching("cyber")).cap ?? euros(sumInsured) })
    if (line === "business_interruption" || (family === "business" && matching("business").length > 0)) {
        facts.events.business = fact("business", termState(matching("business")), { cap: termCap(matching("business")).cap ?? (line === "business_interruption" ? euros(sumInsured) : null) })
    }
    return facts
}
