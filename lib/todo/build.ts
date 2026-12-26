import type { Translations } from "@/contexts/LanguageContext"
import { formatDate } from "@/lib/i18n/format"
import { NON_LIVE_POLICY_STATUSES, isPolicyCoverageActive, resolvePolicyLifecycle } from "@/lib/policy-status"
import { agenda } from "@/lib/review/agenda"
import { renewalKey } from "@/lib/decisions/records"
import { inDays } from "@/lib/review/rules"
import type { AgendaData } from "@/lib/review/signals"
import { resolvePolicyAnalysisState } from "@/lib/wallet/analysis-state"
import { isMarkedNotRenewed } from "@/lib/wallet/lifecycle-note"
import { needsScheduleReview, policyAssetSubjectKey } from "@/lib/wallet/policy-identity"
import { athensDate } from "@/lib/wellness/nudges"

/**
 * One list of what is open for a policyholder, in the order it runs out.
 *
 * «Ενέργειες» used to hold only the engine's cover suggestions, so a household
 * with a policy ending in two weeks, a lapsed car policy and a questionnaire
 * waiting from its advisor opened it and read that there was nothing to do.
 * Nothing here is a new judgement: every row is a state some other page already
 * shows, and links to the page that settles it.
 *
 * Pure. The caller supplies rows it may already read; no severity is consulted
 * (lib/wallet/policy-attention.ts says why).
 */
type Language = "el" | "en"

export type TodoKind =
    | "ended"
    | "ending"
    | "document"
    | "details"
    | "request"
    | "reminder"
    | "plan"
    | "findings"

export interface TodoItem {
    id: string
    kind: TodoKind
    title: string
    /** Which policy, person or page it is about. */
    context: string | null
    /** Athens calendar day, and how far off it is in words. */
    when: { day: string; label: string; overdue: boolean } | null
    href: string | null
    /** Set for a reminder the person wrote themselves: it can be ticked off here. */
    taskId?: string
}

export interface TodoList {
    now: TodoItem[]
    soon: TodoItem[]
    anytime: TodoItem[]
    /** Benefits and ideas from the person's own policies. Nobody waits for these, so nothing counts them. */
    ideas: TodoItem[]
    /** How many policies the list looked at, so an empty list can say what it covered. */
    checked: number
}

export interface TodoPolicy {
    id: string
    lineOfBusiness: string
    status: string
    startDate: Date | null
    endDate: Date | null
    acordData: unknown
    lastAnalyzedAt: Date | null
    insurerName: string
    policyNumber: string
    documentCount: number
}

/** An advisor's questionnaire or a saved task, as `getPendingActionItems` returns it. */
export interface TodoRequest {
    id: string
    source: "questionnaire" | "task"
    title: string
    description?: string
    dueDate?: Date
    actionUrl?: string
}

const NOW_DAYS = 14
const SOON_DAYS = 90
/** After two months a lapsed policy is a loose end, no longer today's news. */
const RECENTLY_ENDED_DAYS = 60
const IDEA_LIMIT = 3

/** Ended cover nobody has accounted for: not renewed here, not marked as let go. */
export function endedWithoutSuccessor<P extends Omit<TodoPolicy, "documentCount">>(policies: readonly P[], now: Date): P[] {
    const covered = new Set(
        policies.filter((policy) => isPolicyCoverageActive(policy, now)).map(policyAssetSubjectKey).filter(Boolean)
    )
    return policies.filter((policy) => {
        if (resolvePolicyLifecycle(policy, now).status !== "expired" || isMarkedNotRenewed(policy)) return false
        const subject = policyAssetSubjectKey(policy)
        return !subject || !covered.has(subject)
    })
}

function relativeDay(days: number, copy: Translations["todo"]): string {
    if (days === 0) return copy.today
    if (days === 1) return copy.tomorrow
    if (days === -1) return copy.yesterday
    return (days > 0 ? copy.inDays : copy.daysAgo).replace("{days}", String(Math.abs(days)))
}

/** Neither has terms to check: one is over by choice, the other is still being read. */
const UNCHECKED: ReadonlySet<string> = new Set(NON_LIVE_POLICY_STATUSES)

export function buildTodo({
    review,
    policies,
    names,
    requests,
    findings,
    language,
    copy,
    unreadReasons,
    deepAnalysisAvailable,
    now,
}: {
    review: AgendaData
    policies: readonly TodoPolicy[]
    /** From policyTitleLines over the same policies. */
    names: ReadonlyMap<string, string>
    requests: readonly TodoRequest[]
    /** Open findings a reviewer has classified; under-review ones are never counted. */
    findings: number
    language: Language
    copy: Translations["todo"]
    /** Why a document was not read, in the words the wallet uses. */
    unreadReasons: Record<"initial_used" | "blocked_quota", string>
    deepAnalysisAvailable: boolean
    now: Date
}): TodoList {
    const today = athensDate(now)
    const list: TodoList = { now: [], soon: [], anytime: [], ideas: [], checked: policies.filter((policy) => !UNCHECKED.has(String(policy.status))).length }
    const when = (day: string) => {
        const days = inDays(day, today)
        return { day, label: `${formatDate(day, language)} · ${relativeDay(days, copy)}`, overdue: days < 0 }
    }
    const place = (item: TodoItem) => {
        const days = item.when ? inDays(item.when.day, today) : null
        // A date further out still waits for the person: it is listed with its day, never dropped.
        list[days === null || days > SOON_DAYS ? "anytime" : days <= NOW_DAYS ? "now" : "soon"].push(item)
    }

    for (const policy of endedWithoutSuccessor(policies, now)) {
        const { endDate } = resolvePolicyLifecycle(policy, now)
        // Letting it end was the decision; the list does not ask about it again.
        if (endDate && review.choices?.get(renewalKey(policy.id, athensDate(endDate))) === "stop") continue
        const item: TodoItem = {
            id: `ended-${policy.id}`,
            kind: "ended",
            title: copy.ended,
            context: [names.get(policy.id), copy.hasEnded].filter(Boolean).join(" · "),
            when: endDate ? when(athensDate(endDate)) : null,
            href: `/wallet/${policy.id}?section=dates#dates`,
        }
        const recent = item.when && -inDays(item.when.day, today) <= RECENTLY_ENDED_DAYS
        list[recent ? "now" : "anytime"].push(item)
    }

    for (const policy of policies) {
        const state = resolvePolicyAnalysisState(policy, { deepAnalysisAvailable })
        const context = names.get(policy.id) ?? null
        const unread = state === "initial_used" || state === "blocked_quota" ? state : null
        if (needsScheduleReview(policy) || unread) {
            list.anytime.push({
                id: `details-${policy.id}`,
                kind: "details",
                title: copy.details,
                // Typing them in is what the person can do; why nothing was read is said beside it.
                context: [context, unread && unreadReasons[unread]].filter(Boolean).join(" · ") || null,
                when: null,
                href: `/wallet/${policy.id}/edit`,
            })
        } else if (state === "blocked_consent" || (state === "failed" && policy.documentCount > 0)) {
            list.now.push({
                id: `document-${policy.id}`,
                kind: "document",
                title: state === "failed" ? copy.unread : copy.consent,
                context,
                when: null,
                href: `/wallet/${policy.id}`,
            })
        }
    }

    for (const request of requests) {
        const item: TodoItem = {
            id: `${request.source}-${request.id}`,
            kind: request.source === "questionnaire" ? "request" : "reminder",
            title: request.title,
            context: request.description ?? null,
            when: request.dueDate ? when(athensDate(request.dueDate)) : null,
            href: request.actionUrl ?? null,
            ...(request.source === "task" ? { taskId: request.id } : {}),
        }
        // Somebody is waiting for the answer to a questionnaire; it does not need a date to be next.
        if (item.kind === "request" && !item.when) list.now.push(item)
        else place(item)
    }

    const { tasks, suggestions } = agenda(review, language)
    const row = (task: (typeof tasks)[number]): TodoItem => ({
        id: task.id,
        kind: task.id.startsWith("end-") ? "ending" : "plan",
        title: task.title,
        context: task.context || null,
        when: task.date ? when(task.date) : null,
        href: task.href,
    })
    for (const task of tasks) place(row(task))
    list.ideas.push(...suggestions.slice(0, IDEA_LIMIT).map(row))

    if (findings > 0) {
        list.anytime.push({
            id: "findings",
            kind: "findings",
            title: copy.findings,
            context: null,
            when: null,
            href: "/protection",
        })
    }

    // Undated first within «now»: an unread document or a waiting advisor has no day
    // to be early for. Then by the calendar, the longest overdue first.
    const byDay = (a: TodoItem, b: TodoItem) => (a.when?.day ?? "").localeCompare(b.when?.day ?? "")
    list.now.sort(byDay)
    list.soon.sort(byDay)
    return list
}

const LEAD_WITHIN_DAYS = 30

/**
 * The one thing the home leads with, or null when nothing presses and the home may
 * suggest something instead. A finding never leads: the home has its own card for those.
 */
export function leadingTodo(list: TodoList, today: string): TodoItem | null {
    const near = list.soon.find((item) => item.when && inDays(item.when.day, today) <= LEAD_WITHIN_DAYS)
    return list.now[0] ?? near ?? list.anytime.find((item) => item.kind === "ended" || item.kind === "details") ?? null
}
