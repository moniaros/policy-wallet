import { entries, rights } from "@/lib/review/service"
import { received } from "@/lib/review/permissions"
import type { PreventionPolicy } from "@/lib/prevention/types"

export async function householdPlan(userId: string, policies: PreventionPolicy[]) {
    const [access, incoming] = await Promise.all([rights(userId), received(userId, "calendar")])
    const owner = access.family ? await entries(userId) : []
    const active = new Set(policies.filter(p => !p.upcoming && !p.historical && !p.sourceChanged).map(p => p.id))
    const members = owner.flatMap(r => r.details.kind === "member" && r.policyId && active.has(r.policyId)
        ? [{ id: r.id, policyId: r.policyId, name: r.details.name, dependant: r.details.dependant }] : [])
    const names = new Map(members.map(m => [m.id, m.name]))
    // A calendar grant never conveys policy details, private notes or the member list.
    const appointments = [
        ...owner.flatMap(r => r.details.kind === "calendar" && !r.details.done && r.policyId && active.has(r.policyId)
            ? [{ id: r.id, date: r.details.date, title: r.details.title, shared: !!r.recipientId,
                policyId: r.policyId, name: names.get(r.details.memberId ?? "") }] : []),
        ...incoming.flatMap(r => r.details.kind === "calendar" && !r.details.done
            ? [{ id: r.id, date: r.details.date, title: r.details.title, shared: true, policyId: null, name: undefined }] : []),
    ].sort((a,b) => a.date.localeCompare(b.date))
    return { appointments, members, family: access.family, paid: access.paid }
}

export type Household = Awaited<ReturnType<typeof householdPlan>>
