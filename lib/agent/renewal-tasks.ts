import { db } from "@/lib/db"
import { presentCustomerIdentity, CUSTOMER_IDENTITY_SIGNAL } from "@/lib/agent-consent"
import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"
import { formatDate } from "@/lib/i18n/format"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"

/** The renewal cron keeps its open task in step for this long before expiry. */
const RENEWAL_WINDOW_DAYS = 90

export interface RenewalTaskView {
    title: string
    description: string
    href: string
    policyId: string
    /** Shown only with the client's name, so it follows the same visibility: the policy is one this agent sees. */
    customerPhone: string | null
    dueDate: Date
    priority: "high" | "medium" | "low"
}

/** The policy a cron-written renewal task is about: `/customers?policy=<id>&renewal=<id>`. */
export function renewalTaskPolicyId(actionUrl: string | null | undefined): string | null {
    const match = /[?&]policy=([^&#]+)/.exec(actionUrl ?? "")
    return match ? decodeURIComponent(match[1]) : null
}

/**
 * What an agent's renewal task says TODAY.
 *
 * The cron stores the task as an English sentence with a countdown in it
 * ("Policy X expires today…") and stops refreshing it once the policy is past
 * its end date, so a Greek agent read English and a month-old lapse still said
 * "today". The stored row is only the reminder; the words, the priority and the
 * link are derived here from the policy as it stands.
 *
 * A task with no entry in the result is stale — the policy is no longer visible
 * to this agent, was renewed, or its outcome is recorded — and is not shown.
 */
export async function currentRenewalTasks(
    agent: { id: string; preferredLanguage?: string | null },
    tasks: Array<{ id: string; type: string; actionUrl: string | null }>,
    language: "el" | "en",
    now: Date = new Date(),
): Promise<Map<string, RenewalTaskView>> {
    const views = new Map<string, RenewalTaskView>()
    const policyByTask = new Map<string, string>()
    for (const task of tasks) {
        const policyId = task.type === "renewal" ? renewalTaskPolicyId(task.actionUrl) : null
        if (policyId) policyByTask.set(task.id, policyId)
    }
    if (policyByTask.size === 0) return views

    const ids = [...new Set(policyByTask.values())]
    const visibility = await getAgentPolicyVisibilityWhere(agent.id)
    const [policies, openRenewals] = await Promise.all([
        db.policy.findMany({
            where: { AND: [visibility, { id: { in: ids } }] },
            select: {
                id: true, ownerUserId: true, status: true, policyNumber: true, insurerName: true,
                lineOfBusiness: true, startDate: true, endDate: true, coverageEndDate: true, acordData: true,
            },
        }),
        db.policyRenewal.findMany({
            where: { policyId: { in: ids }, status: { in: ["pending", "overdue"] } },
            select: { policyId: true },
        }),
    ])
    const relationships = await db.customerRelationship.findMany({
        where: { ...liveAgentRelationshipsWhere(agent.id), policyholderUserId: { in: policies.map((p) => p.ownerUserId) } },
        include: { customer: { select: { id: true, name: true, email: true, image: true, phoneNumber: true, ...CUSTOMER_IDENTITY_SIGNAL } } },
    })
    const open = new Set(openRenewals.map((r) => r.policyId))
    const relByOwner = new Map(relationships.map((r) => [r.policyholderUserId, r]))
    const byId = new Map(policies.map((p) => [p.id, p]))
    const copy = agentWorkspaceCopy[language]

    for (const [taskId, policyId] of policyByTask) {
        const policy = byId.get(policyId)
        const rel = policy && relByOwner.get(policy.ownerUserId)
        if (!policy || !rel || !open.has(policyId)) continue
        const { endDate, daysUntilExpiry: days } = resolvePolicyLifecycle(policy, now)
        if (!endDate || days === null || days > RENEWAL_WINDOW_DAYS) continue

        const branch = normalizeBranch(policy.lineOfBusiness).label[language]
        const customer = presentCustomerIdentity(rel, rel.customer, 1).name
        const number = displayPolicyNumber(policy.policyNumber)
        const line = (days < 0 ? copy.renewalLapsed : days === 0 ? copy.renewalToday : copy.renewalAhead)
            .replace("{date}", formatDate(endDate, language))
        views.set(taskId, {
            title: copy.renewalTask.replace("{customer}", customer).replace("{branch}", branch),
            description: [displayInsurerName(policy.insurerName, branch), number, line].filter(Boolean).join(" · "),
            href: `/customers/${rel.customer.id}/policy/${policy.id}`,
            policyId,
            customerPhone: rel.customer.phoneNumber,
            dueDate: endDate,
            priority: days <= 15 ? "high" : days <= 30 ? "medium" : "low",
        })
    }
    return views
}
