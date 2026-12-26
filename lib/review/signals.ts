import { receiptsFor } from "./receipts"
import { premiumHistory } from "@/lib/wallet/premium-history"
import { inDays, confirmed } from "./rules"
import type { Overview } from "./service"
import type { Key } from "@/lib/i18n/review"
import { isSettled, renewalKey, type RenewalChoice } from "@/lib/decisions/records"

/** The person's own choice about each ending term, by `renewalKey`. */
export type RenewalChoices = ReadonlyMap<string, RenewalChoice | null>
export const renewalSettled = (choices: RenewalChoices | undefined, policyId: string, end: string | null) =>
    !!end && isSettled(choices?.get(renewalKey(policyId, end)) ?? null)

export function signals(v: Overview, lead = 90) {
    const rows: { id: string; key: Key; href: string; date: string; label: string; urgent: boolean }[] = []
    const within = (date: string) => inDays(date, v.today) >= 0 && inDays(date, v.today) <= lead
    const month = v.today.slice(0, 7)
    for (const p of v.active) {
        const decision = v.records.find(
            (r) => r.policyId === p.id && r.details.kind === "renewal" && r.details.end === p.end,
        )?.details
        const resolved = (decision?.kind === "renewal" && decision.outcome !== "considering") || renewalSettled(v.choices, p.id, p.end)
        const href = "/review?view=cost#policy-" + p.id
        if (!resolved && p.end && within(p.end))
            rows.push({
                id: "end" + p.id + p.end,
                key: "expires",
                date: p.end,
                label: p.label,
                href,
                urgent: true,
            })
        const h = premiumHistory(p.documents, p.policyNumber)
        if (!resolved && h.change?.amount) {
            const latest = h.entries[0]
            const document = p.documents.find((d) => d.id === latest.id)
            if (
                document &&
                (inDays(v.today, document.uploadedAt.toISOString().slice(0, 10)) <= 30 ||
                    (p.end && within(p.end)))
            )
                rows.push({
                    id: "price" + latest.id,
                    key: latest.notice ? "offerChange" : "change",
                    date: latest.date,
                    label: p.label,
                    href,
                    urgent: true,
                })
        }
        if (p._count.gapInstances && v.permission.family)
            rows.push({
                id: "gap" + p.id + p._count.gapInstances,
                key: "gaps",
                date: "",
                label: p.label,
                href: "/protection",
                urgent: false,
            })
        for (const d of p.duties)
            if (d.dueBy && within(d.dueBy))
                rows.push({
                    id: "duty" + p.id + d.id + d.dueBy,
                    key: "duty",
                    date: d.dueBy,
                    label: p.label,
                    href: "/wallet/" + p.id,
                    urgent: true,
                })
    }
    for (const b of v.plan) {
        const end = b.item.kind === "benefit" ? b.deadline : null
        const date = b.date || end
        if (
            !date ||
            !within(date) ||
            b.item.activationUnconfirmed ||
            b.reminder ||
            b.changed ||
            b.stale ||
            b.item.state !== "documented"
        )
            continue
        rows.push({
            id: "task" + b.item.id + b.item.sourceVersion + date,
            key: b.item.origin === "condition" ? "duty" : b.status === "unused" ? "unused" : b.item.kind === "benefit" ? "benefits" : "next",
            date,
            label: b.policy.label,
            href: "/wellness#" + b.item.id,
            urgent: true,
        })
    }
    for (const b of v.benefits) {
        if (b.status !== "used" || b.stale) continue
        const recorded = receiptsFor(v, b)
            .filter((r) => r.current)
            .map((r) => r.details.date)
        const date = [...recorded, b.usedOn, !recorded.length && !b.usedOn ? b.completedOn : null]
            .filter((d): d is string => !!d && d.startsWith(month))
            .sort()
            .at(-1)
        if (date)
            rows.push({
                id: "used" + b.item.id + date,
                key: "used",
                date,
                label: b.policy.label,
                href: "/review?view=benefits#use-" + b.item.id,
                urgent: false,
            })
    }
    for (const { id, date, view, policyId } of followUps(v, lead)) {
        rows.push({
            id: id + date,
            key: "follow",
            date,
            label: v.active.find((p) => p.id === policyId)?.label ?? "",
            href: recordLink(view, id, policyId),
            urgent: true,
        })
    }
    for (const r of v.records) {
        const d = r.details
        if (d.kind === "renewal" && confirmed(d) !== null && d.date.startsWith(month))
            rows.push({
                id: "saved" + r.id,
                key: "confirmed",
                date: d.date,
                label: "",
                href: "/review?view=value&period=month",
                urgent: false,
            })
    }
    return rows.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.date.localeCompare(b.date))
}
export function preference(v: Overview) {
    const row = v.records.find((r) => r.details.kind === "settings")
    return row?.details.kind === "settings" ? row.details : null
}

// A notification link must honour the same window and urgency rules as delivery and retries.
export function alertSignals(v: Overview, settings: NonNullable<ReturnType<typeof preference>>) {
    if (!v.permission.monitor || settings.cadence === "off") return []
    return signals(v, settings.lead).filter((row) => settings.cadence === "monthly" || row.urgent)
}

export type AgendaData = Pick<Overview, "today" | "plan" | "records" | "permission"> & {
    choices?: RenewalChoices
    active: Pick<Overview["active"][number], "id" | "label" | "duties" | "end">[]
}

export function followUps(v: AgendaData, lead = 90, includeOverdue = false) {
    if (!v.permission.paid) return []
    return v.records
        .flatMap((r) => {
            const d = r.details
            if (r.policyId && !v.active.some((p) => p.id === r.policyId)) return []
            if (d.kind === "calendar" && !v.permission.family) return []
            if (
                d.kind === "packet" &&
                (!v.permission.advice || !r.recipientId || (d.reply && d.progress !== "discuss"))
            )
                return []
            if (d.kind === "claim" && (!v.permission.family || d.stage === "closed")) return []
            if (d.kind === "renewal" && d.end !== v.active.find((p) => p.id === r.policyId)?.end) return []
            const date = d.kind === "calendar" && !d.done ? d.date : "due" in d ? d.due : null
            const view = d.kind === "renewal" ? "cost" : d.kind === "calendar" ? "family" : d.kind

            if (!date || (!includeOverdue && inDays(date, v.today) < 0) || inDays(date, v.today) > lead)
                return []
            return [{ date, view, id: r.id, policyId: r.policyId, details: d }]
        })
        .sort((a, b) => a.date.localeCompare(b.date))
}

export function recordLink(view: string, id: string, policyId: string | null) {
    return "/review?view=" + view + (view === "cost" ? "#policy-" + policyId : "#record-" + id)
}
