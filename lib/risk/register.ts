import { changedSince, type RiskDecision } from "./decisions"
import type { RiskPriority, RiskStatus } from "@/lib/services/gap-engine/risk-types"

/**
 * The risk register: every risk of every client, and what was decided about it.
 *
 * Pure. `register-data.ts` reads; the page and the plan both group through
 * `riskState`, so the register can never count a risk as open that the client's
 * own plan shows as decided.
 */

/** decide, follow, find out, know, finished */
export type RiskState = "open" | "decided" | "check" | "covered" | "done"

export function riskState(risk: { status: RiskStatus; decision: { done: boolean } | null }): RiskState {
    if (risk.decision) return risk.decision.done ? "done" : "decided"
    if (risk.status === "needs_review") return "check"
    return risk.status === "already_covered" ? "covered" : "open"
}

export const REGISTER_VIEWS = ["risk", "client", "review"] as const
export type RegisterViewId = (typeof REGISTER_VIEWS)[number]

export interface RegisterClient {
    id: string
    name: string
    phone: string | null
    email: string | null
    /** False while the client has not accepted: only the policies are read. */
    shared: boolean
}

export interface RegisterRow {
    clientId: string
    riskId: string
    state: RiskState
    status: RiskStatus
    priority: RiskPriority
    choice: RiskDecision["choice"] | null
    due: string | null
    /** The review date has passed and the decision is not finished. */
    overdue: boolean
    /** The risk looks different from when it was decided. */
    changed: boolean
}

export interface Register {
    clients: RegisterClient[]
    rows: RegisterRow[]
    /** Risk names, in the reader's language. */
    names: Record<string, string>
    /** Clients whose reading failed: named as a count, never left out in silence. */
    failed: number
    total: number
}

export function registerRow(clientId: string, risk: { riskId: string; status: RiskStatus; priority: RiskPriority }, decision: RiskDecision | null, today: string): RegisterRow {
    const running = !!decision && !decision.done
    return {
        clientId, riskId: risk.riskId, status: risk.status, priority: risk.priority,
        state: riskState({ status: risk.status, decision }),
        choice: decision?.choice ?? null, due: decision?.due ?? null,
        overdue: running && !!decision.due && decision.due < today,
        changed: running && changedSince(decision, risk.status),
    }
}

const RANK: Record<RiskPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 }
export const byPriority = (a: Pick<RegisterRow, "priority">, b: Pick<RegisterRow, "priority">) => RANK[a.priority] - RANK[b.priority]
export const needsLook = (row: RegisterRow) => row.overdue || row.changed

const count = (rows: readonly RegisterRow[], state: RiskState) => rows.filter((r) => r.state === state).length

function group(rows: readonly RegisterRow[], key: "riskId" | "clientId") {
    const groups = new Map<string, RegisterRow[]>()
    for (const row of rows) {
        const members = groups.get(row[key])
        if (members) members.push(row)
        else groups.set(row[key], [row])
    }
    return [...groups].map(([id, members]) => ({
        id,
        rows: members,
        open: count(members, "open"), decided: count(members, "decided") + count(members, "done"), check: count(members, "check"), covered: count(members, "covered"),
        /** Open, and with no active policy for it in the wallet. */
        uninsured: members.filter((r) => r.state === "open" && r.status !== "applicable").length,
        look: members.filter(needsLook).length,
        /** The heaviest rank among the undecided ones; 9 when there is none. */
        rank: Math.min(9, ...members.filter((r) => r.state === "open").map((r) => RANK[r.priority])),
        urgent: members.filter((r) => r.state === "open" && RANK[r.priority] <= 1).length,
    }))
}
export type RegisterGroup = ReturnType<typeof group>[number]

/** Risks that touch the most undecided clients first, by weight. */
export const byRisk = (rows: readonly RegisterRow[]) =>
    group(rows, "riskId").sort((a, b) => b.urgent - a.urgent || b.open - a.open || b.check - a.check || a.id.localeCompare(b.id))

export const byClient = (rows: readonly RegisterRow[]) =>
    group(rows, "clientId").sort((a, b) => Number(b.look > 0) - Number(a.look > 0) || b.urgent - a.urgent || b.open - a.open || b.check - a.check || a.id.localeCompare(b.id))

export function registerTotals({ clients, rows }: Pick<Register, "clients" | "rows">) {
    const withDecision = new Set(rows.filter((r) => r.choice).map((r) => r.clientId))
    return {
        clients: clients.length,
        undecided: count(rows, "open"),
        noDecision: clients.filter((c) => !withDecision.has(c.id) && rows.some((r) => r.clientId === c.id && r.state === "open")).length,
        overdue: rows.filter((r) => r.overdue).length,
        changed: rows.filter((r) => r.changed).length,
        look: rows.filter(needsLook).length,
        notShared: clients.filter((c) => !c.shared).length,
    }
}
