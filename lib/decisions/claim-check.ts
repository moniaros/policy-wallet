import type { CoverFact, PolicyFacts } from "@/lib/risk/policy-facts"
import type { ClaimEvent } from "./records"

/**
 * Claim, or pay it yourself?
 *
 * The answer turns on a number nobody but the insurer knows: how much dearer the
 * next years become after a claim. So the check never invents it. Without it, it
 * says how large that rise may be before claiming stops paying off.
 *
 * Cover the document does not confirm is counted from zero, as in the loss test.
 * Pure.
 */
export interface ClaimInput { damage: number; excess: number | null; rise: number | null; years: number }

export interface ClaimReading {
    state: CoverFact["state"]
    /** What the policy would pay after the excess. */
    pays: { min: number; max: number }
    /** Paid by the person when they claim: excess and anything over the limit. */
    keeps: { min: number; max: number }
    excessKnown: boolean
    belowExcess: boolean
    overLimit: boolean
    /** Extra premium over the years, or null while the insurer has not said. */
    riseTotal: number | null
    /** Claiming minus paying it yourself; positive favours claiming. Null while the rise is unknown. */
    gain: { min: number; max: number } | null
    /** The yearly rise at which both cost the same, on the most the policy could pay. */
    evenRise: number
}

const cents = (value: number) => Math.round(value * 100) / 100

export function factFor(event: ClaimEvent, policy: Pick<PolicyFacts, "events">): CoverFact | null {
    return event === "other" ? null : (policy.events[event] ?? null)
}

/** The excess in euros for this damage, or null when the policy leaves it open. */
export function statedExcess(fact: CoverFact | null, damage: number): number | null {
    const d = fact?.deductible
    if (!d) return null
    if (d.percent !== null) {
        if (d.percentOf !== "loss") return null
        return cents(Math.min(d.maximum ?? Infinity, Math.max(d.minimum ?? 0, (damage * d.percent) / 100)))
    }
    return d.amount
}

export function checkClaim(fact: CoverFact | null, input: ClaimInput): ClaimReading {
    const state = fact?.note === "contentsOnly" ? "unstated" : (fact?.state ?? "unstated")
    const cap = !fact || fact.unlimited ? null : fact.cap
    const excess = input.excess ?? 0
    const share = Math.min(100, fact?.coinsurance ?? 0) / 100
    const covered = Math.max(0, Math.min(input.damage - excess, cap ?? Infinity)) * (1 - share)
    const max = state === "no" ? 0 : cents(covered)
    const min = state === "yes" && input.excess !== null ? max : 0
    const riseTotal = input.rise === null ? null : cents(input.rise * input.years)
    return {
        state,
        pays: { min, max },
        keeps: { min: cents(input.damage - max), max: cents(input.damage - min) },
        excessKnown: input.excess !== null,
        belowExcess: input.excess !== null && input.damage <= input.excess,
        overLimit: cap !== null && input.damage - excess > cap,
        riseTotal,
        gain: riseTotal === null ? null : { min: cents(min - riseTotal), max: cents(max - riseTotal) },
        evenRise: cents(max / input.years),
    }
}

/** What the sum says, in one word. `depends` whenever the range crosses zero. */
export function claimVerdict(reading: ClaimReading): "notCovered" | "belowExcess" | "claimAhead" | "selfAhead" | "depends" | "excessUnknown" | "riseUnknown" {
    if (reading.state === "no") return "notCovered"
    if (reading.belowExcess) return "belowExcess"
    // Cover is stated, so what is missing is a number on paper and not an answer from the insurer.
    if (reading.state === "yes" && !reading.excessKnown) return "excessUnknown"
    if (reading.gain === null) return "riseUnknown"
    if (reading.gain.min > 0) return "claimAhead"
    if (reading.gain.max <= 0) return "selfAhead"
    return "depends"
}
