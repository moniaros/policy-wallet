import { LOSS_EVENTS, policyFacts, type LossEvent, type PolicyFacts } from "./policy-facts"

/** One event a policy states it covers, and whether another active policy states it too. Null for a building or a car: another one is another risk. */
export interface RenewalStake { event: LossEvent; cap: number | null; elsewhere: boolean | null }

type Stored = Parameters<typeof policyFacts>[0]

/**
 * What a client loses if this policy is not renewed.
 *
 * Only what the document states as covered. «Not stated» is left out here and
 * said on the page, because a cover nobody read cannot be promised as a loss.
 */
export function renewalStakes(policy: Stored, others: readonly Stored[]): RenewalStake[] {
    const facts = policyFacts(policy)
    const rest = others.map((other) => policyFacts(other))
    const states = (f: PolicyFacts, event: LossEvent) => f.events[event]?.state === "yes"
    return LOSS_EVENTS.filter((event) => states(facts, event)).map((event) => {
        const own = facts.events[event]!
        const thing = event === "earthquake" || event === "flood" || event === "fire" || event === "car"
        return { event, cap: own.cap ?? (thing && event !== "car" ? facts.insuredValue : null), elsewhere: thing ? null : rest.some((f) => states(f, event)) }
    })
}
