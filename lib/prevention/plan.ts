import { itemDeadline } from "./reminder-dates"
import { usageForItem } from "./personalization"
import type { BenefitUseView, PreventionItem, PreventionPolicy, ProgressView } from "./types"

export function preventionPlan(items: PreventionItem[], policies: PreventionPolicy[], progress: ProgressView[], uses: BenefitUseView[], today: string) {
    const policyById = new Map(policies.map(p => [p.id, p]))
    const progressById = new Map(progress.map(p => [p.itemKey, p]))
    const rows = [...new Map(items.map(item => [item.id, item])).values()].flatMap(item => {
        const policy = policyById.get(item.policyId)
        if (!policy || policy.historical || policy.sourceChanged || policy.upcoming || item.state === "historical") return []
        const saved = progressById.get(item.id)
        const changed = !!saved?.sourceVersion && saved.sourceVersion !== item.sourceVersion
        const step = changed ? undefined : saved
        const use = usageForItem(item, uses)
        const stale = !!use && use.sourceVersion !== item.sourceVersion
        const completed = !!item.legacyCheckup && step?.status === "done"
        // Completing a preparation step is not evidence that a service was used.
        const status = completed || (!stale && use?.status === "used") ? "used" as const :
            !stale && use?.status === "not_used" ? "unused" as const : "unknown" as const
        const end = item.period ? new Date(Date.parse(item.period.end) - 86400000).toISOString().slice(0, 10) : policy.expires
        const deadline = itemDeadline(policy.expires && end && policy.expires < end ? policy.expires : end, item.dueOn)
        const boundary = item.dueOn && deadline === item.dueOn ? "duty" :
            item.period && deadline === end ? "period" : "expiry"
        const reviewOnly = changed || stale || !!item.activationUnconfirmed
        const dutyToday = !reviewOnly && item.origin === "condition" && item.state === "documented" && item.dueOn === today
        const reminder = step?.remindAt && (!deadline || step.remindAt <= deadline) &&
            (!step.plannedFor || step.remindAt <= step.plannedFor) ? step.remindAt : null
        const date = dutyToday ? today : [reminder, step?.plannedFor, item.dueOn].filter((d): d is string => !!d && (!deadline || d <= deadline)).sort()[0] ?? null
        const dateType = !date ? null : date === item.dueOn ? "duty" : date === reminder ? "reminder" : "appointment"
        const lead = dutyToday ? 0 : date === today && !reviewOnly && dateType !== "duty" ? 1 : 2
        return [{ item, policy, step, changed, boundary, dateType, lead, reviewOnly, dismissed: saved?.status === 'dismissed', finished: saved?.status === 'done', status, completed, completedOn: completed ? step?.completedOn ?? null : null, stale, deadline, date, reminder, usedOn: status === "used" ? use?.usedOn ?? null : null }]
    })
    const byDeadline = (a: typeof rows[number], b: typeof rows[number]) =>
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999")
    const benefits = rows.filter(r => r.item.kind === "benefit").sort(byDeadline)
    const open = rows.filter(r => !r.finished && !r.dismissed && r.status !== "used" &&
        (r.step?.status !== "later" || r.reminder || r.step.plannedFor) && (!r.deadline || r.deadline >= today))
    const priority = (row: typeof rows[number]) => {
        if (row.date && row.date <= today) return 0
        if (row.date || row.step?.status === "planned") return 1
        if (row.reviewOnly || row.item.state === "conflicting" || row.item.origin === "condition") return 2
        if (row.status === "unused") return 2
        if (row.item.kind === "benefit") return 3
        return row.item.kind === "preparation" ? 5 : 4
    }
    const plan = open.sort((a, b) => a.lead - b.lead || priority(a) - priority(b) ||
        (a.date ?? "9999").localeCompare(b.date ?? "9999") ||
        Number(b.dateType === "duty") - Number(a.dateType === "duty") ||
        (a.date ? 0 : byDeadline(a, b)) || a.item.id.localeCompare(b.item.id))
    return { plan, benefits }
}
