import { translator } from "@/lib/i18n/review"
import { formatDate } from "@/lib/i18n/format"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { followUps, recordLink, renewalSettled, type AgendaData } from "./signals"
import { inDays } from "./rules"

type Task = { id: string; href: string; title: string; context: string; date: string | null; priority: number }

// The on-screen plan also includes overdue and already scheduled tasks.
// Notification eligibility stays narrower to avoid repeat messages.
export function agenda(v: AgendaData, lang: "en" | "el") {
    const t = translator(lang)
    const tasks: Task[] = []
    const due = (date: string | null) => !!date && inDays(date, v.today) <= 90
    for (const { date, view, id, policyId, details } of followUps(v, 90, true)) {
        const label = v.active.find((p) => p.id === policyId)?.label
        tasks.push({
            date,
            id,
            href: recordLink(view, id, policyId),
            title: details.kind === "calendar" ? details.title : t(details.kind),
            context: [t("follow"), label].filter(Boolean).join(" · "),
            priority: 1,
        })
    }
    for (const p of v.active) {
        const decided = renewalSettled(v.choices, p.id, p.end) || v.records.some(
            (r) =>
                r.policyId === p.id &&
                r.details.kind === "renewal" &&
                r.details.end === p.end &&
                r.details.outcome !== "considering",
        )
        if (p.end && p.end >= v.today && due(p.end) && !decided)
            tasks.push({
                date: p.end,
                id: "end-" + p.id,
                href: "/wallet/" + p.id + "/renewal",
                title: decisionCopy[lang].renewal.todo,
                context: p.label + " · " + t("expires"),
                priority: 2,
            })
        for (const d of p.duties) {
            if (d.dueBy && !due(d.dueBy)) continue
            tasks.push({
                date: d.dueBy ?? null,
                id: p.id + "-" + d.id,
                href: "/wallet/" + p.id,
                title: t("duty"),
                context: p.label + " · " + (d.summary?.[lang] || d.text),
                priority: 0,
            })
        }
    }
    const suggestions: Task[] = []
    for (const b of v.plan) {
        if (b.item.origin === 'renewal' && !b.date && b.policy.expires && due(b.policy.expires)) continue
        const verify = b.stale || b.changed || b.item.activationUnconfirmed
        const review =
            !verify && b.item.kind === "benefit" && b.item.state === "documented" && b.deadline && due(b.deadline)
                ? b.deadline
                : null
        const date = b.date || review
        if (date && !due(date)) continue
        const reason = b.item.origin === "condition" ? b.item.state === "documented" ? "duty" : "checkTerms" : verify
            ? "checkTerms"
            : b.date
              ? "planned"
              : review
                ? "reviewBy"
                : b.status === "unused"
                  ? "unused"
                  : "suggested"
        const task = {
            date,
            id: b.item.id,
            href: "/wellness#" + b.item.id,
            title: b.item.title[lang] || b.item.title.en || b.item.title.el,
            context: b.policy.label + " · " + t(reason),
            priority: b.item.dueOn ? 0 : b.date ? 1 : 3,
        }
        if (date) tasks.push(task)
        else suggestions.push(task)
    }
    tasks.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.priority - b.priority)
    const first = tasks[0]
    const next = first?.date && inDays(first.date, v.today) <= 30 ? first : (suggestions[0] ?? first)
    const describe = (task: Task) =>
        [task.context, task.date && formatDate(task.date, lang), task.date && task.date <= v.today && t("urgent")]
            .filter(Boolean)
            .join(" · ")
    return { tasks, suggestions, next, describe }
}
