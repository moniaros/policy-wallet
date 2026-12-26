import { calendarDaysUntil } from "@/lib/policy-status"
import { changedSince } from "./decisions"
import { reportResults } from "./loss-view"
import { riskState } from "./register"
import type { PlanRisk, RiskWorkspace } from "./workspace"

/**
 * What a talk with a client should cover, from what the app holds today.
 *
 * Nothing here is a recommendation: it is the open work, in the order it runs
 * out. An empty agenda means nothing was found, never that all is well.
 */
export const RENEWAL_WINDOW = 90
const TOP_RISKS = 6

export interface MeetingAgenda {
    renewals: { id: string; title: string; ends: string }[]
    /** Decisions whose review date passed, or whose risk has changed since. */
    reviews: { risk: PlanRisk; overdue: boolean; changed: boolean }[]
    decide: PlanRisk[]
    /** Undecided risks beyond the ones listed. */
    more: number
    /** Events with money left uncovered, worst reading, from the figures already saved. */
    losses: ReturnType<typeof reportResults>
    /** One missing fact, and the risks it would settle: the fact that settles most comes first. */
    ask: { fact: string; risks: string[] }[]
}

export function meetingAgenda(workspace: RiskWorkspace, today: string, now: Date): MeetingAgenda {
    const open = workspace.risks.filter((r) => riskState(r) === "open")
    const ask = new Map<string, string[]>()
    for (const risk of workspace.risks) {
        if (riskState(risk) !== "check") continue
        for (const fact of risk.missing) ask.set(fact, [...(ask.get(fact) ?? []), risk.name])
    }
    return {
        renewals: workspace.policies.flatMap((p) => {
            const days = p.ends ? calendarDaysUntil(new Date(p.ends), now) : null
            return days !== null && days >= 0 && days <= RENEWAL_WINDOW ? [{ id: p.id, title: p.title, ends: p.ends! }] : []
        }).sort((a, b) => a.ends.localeCompare(b.ends)),
        reviews: workspace.risks.flatMap((risk) => {
            const { decision } = risk
            if (!decision || decision.done) return []
            const overdue = !!decision.due && decision.due < today
            const changed = changedSince(decision, risk.status)
            return overdue || changed ? [{ risk, overdue, changed }] : []
        }),
        decide: open.slice(0, TOP_RISKS),
        more: Math.max(0, open.length - TOP_RISKS),
        losses: reportResults(workspace).filter(({ result }) => result.left.max > 0),
        ask: [...ask].map(([fact, risks]) => ({ fact, risks })).sort((a, b) => b.risks.length - a.risks.length || a.fact.localeCompare(b.fact, "el")).slice(0, 8),
    }
}

export const agendaEmpty = (agenda: MeetingAgenda, tasks: number) =>
    tasks === 0 && [agenda.renewals, agenda.reviews, agenda.decide, agenda.losses, agenda.ask].every((list) => list.length === 0)
