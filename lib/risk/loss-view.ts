import { isPeril, policiesFor, runLossTest, type Household, type LossInput, type LossPolicy, type LossResult } from "./loss-test"
import { LOSS_EVENTS, type LossEvent } from "./policy-facts"
import type { RiskWorkspace } from "./workspace"

/** Which policies one card tests: a building or a car is tested on its own, everything else together. */
export interface LossSubject { event: LossEvent; key: string; policies: LossPolicy[]; choices: LossPolicy[] }

export const inputKey = (event: LossEvent, policyId?: string) => (policyId ? `${event}:${policyId}` : event)

export function lossSubject(event: LossEvent, policies: readonly LossPolicy[], chosen?: string): LossSubject {
    const choices = policiesFor(event, policies)
    if (!isPeril(event) && event !== "car") return { event, key: inputKey(event), policies: choices, choices: [] }
    const policy = choices.find((p) => p.id === chosen) ?? choices[0]
    return { event, key: inputKey(event, policy?.id), policies: policy ? [policy] : [], choices }
}

/** The figure the policy itself states: a rebuilding cost or a vehicle's value. Never the sum insured. */
export function statedAmount(subject: LossSubject): number | null {
    const policy = subject.policies[0]
    if (!policy) return null
    return isPeril(subject.event) ? policy.rebuildCost : subject.event === "car" ? policy.vehicleValue : null
}

/** Buildings share one rebuilding cost, so it is typed once and not three times. */
export function amountOf(subject: LossSubject, inputs: Record<string, LossInput>): { amount: number | null; fromPolicy: boolean } {
    const id = subject.policies[0]?.id
    const keys = isPeril(subject.event) ? [subject.key, ...LOSS_EVENTS.filter(isPeril).map((e) => inputKey(e, id))] : [subject.key]
    const typed = keys.map((key) => inputs[key]?.amount).find((amount) => amount !== undefined)
    return typed !== undefined ? { amount: typed, fromPolicy: false } : { amount: statedAmount(subject), fromPolicy: statedAmount(subject) !== null }
}

export function testSubject(subject: LossSubject, household: Household, inputs: Record<string, LossInput>): LossResult {
    return runLossTest(subject.event, household, subject.policies, { ...inputs[subject.key], amount: amountOf(subject, inputs).amount })
}

/** Does the event concern this person? A policy for it settles the question; an unanswered profile keeps it in view. */
export function concerns(event: LossEvent, workspace: Pick<RiskWorkspace, "owns" | "policies">): boolean {
    if (policiesFor(event, workspace.policies).length > 0) return true
    if (isPeril(event)) return workspace.owns.home !== false
    if (event === "car") return workspace.owns.car !== false
    if (event === "business") return workspace.owns.business === true
    return true
}

/** Every event the saved figures can answer, one line per building or car. For the printed report. */
export function reportResults(workspace: RiskWorkspace) {
    const inputs = workspace.figures?.inputs ?? {}
    const household = workspace.figures ?? workspace.household
    return LOSS_EVENTS.filter((event) => concerns(event, workspace)).flatMap((event) => {
        const { choices } = lossSubject(event, workspace.policies)
        return (choices.length > 0 ? choices.map((c) => c.id) : [undefined])
            .map((id) => lossSubject(event, workspace.policies, id))
            .map((subject) => ({ subject, result: testSubject(subject, household, inputs) }))
            .filter(({ result }) => result.loss !== null)
    })
}
