import { createHash } from "node:crypto"
import { db } from "@/lib/db"
import { displayPersonName, displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { isAgentRole } from "@/lib/auth/require-agent"
import { visibleRenewalPolicies } from "./renewal-access"
import { getUserTenantMembership } from "@/lib/services/team.service"

type Term = { id: string; coverageEndDate: Date | null }
export function taskKey(creator: string, policy: Term) {
    // A new coverage period needs a fresh review. No customer details in Tasks.
    return "rr_" + createHash("sha256").update(JSON.stringify([creator, policy.id, policy.coverageEndDate])).digest("hex")
}
export const reviewLink = (id: string) => "/renewals/review?focus=" + encodeURIComponent(id)

export async function loadReviewTasks(userId: string, book: Term[]) {
    const policies = new Map(book.map(p => [reviewLink(p.id), p]))
    const records = await db.userTask.findMany({
        where: { type: "renewal_review", OR: [{ userId }, { creatorUserId: userId }] },
        select: { id: true, userId: true, creatorUserId: true, status: true, dueDate: true, actionUrl: true,
            updatedAt: true, description: true, completedAt: true, user: { select: { name: true } } },
        orderBy: { dueDate: "asc" },
    })
    return records.flatMap(r => {
        const p = policies.get(r.actionUrl ?? "")
        if (!p || !r.creatorUserId || taskKey(r.creatorUserId, p) !== r.id) return []
        return [{ id: r.id, policyId: p.id, mine: r.creatorUserId === userId, assignedToMe: r.userId === userId,
            name: displayPersonName(r.user.name), done: r.status === "completed", due: r.dueDate?.toISOString().slice(0,10) ?? null,
            decision: r.description, completedAt: r.completedAt?.toISOString() ?? null, version: r.updatedAt.toISOString() }]
    })
}
export type ReviewTask = Awaited<ReturnType<typeof loadReviewTasks>>[number]

// Membership alone grants no access. Both agents must independently see the
// specific policy. Run again on submit, even when the picker was just rendered.
export async function eligibleReviewers(actorId: string, seats: number | null, ids: string[]) {
    if (!ids.length || (seats !== null && seats < 2)) return []
    const membership = await getUserTenantMembership(actorId)
    if (!membership || !["manager", "owner"].includes(membership.role)) return []
    const members = await db.tenantMembership.findMany({
        where: { tenantId: membership.tenantId, status: "active", userId: { not: actorId } },
        select: { user: { select: { id: true, roles: true, name: true, preferredLanguage: true } } },
    })
    const candidates = await Promise.all(members.map(async ({ user }) => {
        if (!isAgentRole(user.roles)) return null
        const policies = await db.policy.findMany({
            where: { ...await visibleRenewalPolicies(user), id: { in: ids } }, select: { id: true },
        })
        return policies.length ? { id: user.id, name: displayPersonName(user.name), language: user.preferredLanguage, ids: policies.map(p => p.id) } : null
    }))
    return candidates.filter(c => c !== null)
}

// Generic task surfaces also run after a term rolls over or access ends.
// Resolve the label only while the task still matches a visible, current term.
export async function currentTaskLabels(user: { id: string; roles: string | null }, tasks: {
    id: string; type: string; actionUrl: string | null; creatorUserId: string | null
}[]) {
    const labels = new Map<string, string>()
    const reviews = tasks.filter(t => t.type === "renewal_review")
    if (!reviews.length || !isAgentRole(user.roles)) return labels
    const prefix = reviewLink("")
    const ids = reviews.flatMap(t => t.actionUrl?.startsWith(prefix) ? [t.actionUrl.slice(prefix.length)] : [])
    const policies = await db.policy.findMany({
        where: { ...await visibleRenewalPolicies(user), id: { in: ids } },
        select: { id: true, coverageEndDate: true, insurerName: true, policyNumber: true },
    })
    const byLink = new Map(policies.map(p => [reviewLink(p.id), p]))
    for (const task of reviews) {
        const p = byLink.get(task.actionUrl ?? "")
        if (!p || !task.creatorUserId || task.id !== taskKey(task.creatorUserId, p)) continue
        labels.set(task.id, [displayInsurerName(p.insurerName), displayPolicyNumber(p.policyNumber)].filter(Boolean).join(" · "))
    }
    return labels
}
