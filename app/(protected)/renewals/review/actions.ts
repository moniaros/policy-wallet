"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"
import { eligibleReviewers, reviewLink, taskKey } from "@/lib/agent/review-tasks"
import { reviewDocuments } from "@/lib/agent/portfolio-data"
import { unreadTerms } from "@/lib/agent/renewal-review"
import { getPolicyAccess } from "@/lib/policy-access"
import { canAgentTriggerManualAnalysis, resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { workflowCopy } from "@/lib/i18n/review-workflow"
import { db } from "@/lib/db"

const input = z.object({
    policyId: z.string().min(1).max(128), expiry: z.string().datetime().nullable(),
    taskId: z.string().optional(), version: z.string().datetime().optional(),
    action: z.enum(["schedule", "complete", "reopen"]),
    decision: z.enum(["verified", "discuss", "documents"]).optional(),
    due: z.string().date().optional(), reviewer: z.string().max(128).optional(),
})

export async function saveReview(data: z.infer<typeof input>) {
    const { dbUser } = await getAuthenticatedUser()
    const parsed = input.safeParse(data)
    if (!parsed.success || !isAgentRole(dbUser.roles)) return false
    const value = parsed.data
    const policy = await db.policy.findFirst({
        where: { ...await visibleRenewalPolicies(dbUser), id: value.policyId,
            coverageEndDate: value.expiry ? new Date(value.expiry) : null },
        select: { id: true, coverageEndDate: true },
    })
    if (!policy) return false
    const current = value.taskId ? await db.userTask.findFirst({
        where: { id: value.taskId, type: "renewal_review", OR: [{ userId: dbUser.id }, { creatorUserId: dbUser.id }] },
        select: { id: true, creatorUserId: true, userId: true, updatedAt: true },
    }) : null
    if (value.taskId && (!current?.creatorUserId || current.id !== taskKey(current.creatorUserId, policy) ||
        current.updatedAt.toISOString() !== value.version)) return false

    const complete = value.action === "complete"
    const schedule = value.action === "schedule"
    if (complete && !value.decision) return false
    if (schedule && !value.due) return false
    let userId = current?.userId ?? dbUser.id
    let language = resolveUserLanguage(dbUser.preferredLanguage)
    if (schedule && value.reviewer && current && current.creatorUserId !== dbUser.id) return false
    if (schedule && value.reviewer === "self") userId = dbUser.id
    const reviewer = schedule && value.reviewer && value.reviewer !== "self" ? value.reviewer : userId
    if (!complete && reviewer !== dbUser.id) {
        const { limits } = await resolveAgentEntitlements(dbUser.id)
        const members = await eligibleReviewers(dbUser.id, limits.teamMembers, [policy.id])
        const member = members.find(m => m.id === reviewer)
        if (!member) return false
        userId = member.id
        language = resolveUserLanguage(member.language)
    }
    const t = workflowCopy[language]
    const change = {
        userId, status: complete ? "completed" : "pending", completedAt: complete ? new Date() : null,
        description: complete && value.decision ? t[value.decision] : null,
        ...(schedule ? { dueDate: new Date(value.due!) } : {}),
    }
    if (current) {
        const result = await db.userTask.updateMany({
            where: { id: current.id, updatedAt: current.updatedAt, userId: current.userId, creatorUserId: current.creatorUserId },
            data: { ...change, ...(userId !== current.userId ? { title: t.task, actionLabel: t.open } : {}) },
        })
        if (!result.count) return false
    } else {
        if (value.action === "reopen") return false
        const result = await db.userTask.createMany({ skipDuplicates: true, data: [{
            id: taskKey(dbUser.id, policy), creatorUserId: dbUser.id, type: "renewal_review",
            title: t.task, actionLabel: t.open, actionUrl: reviewLink(policy.id), ...change,
        }] })
        if (!result.count) return false
    }
    revalidatePath("/renewals/review")
    revalidatePath("/tasks")
    revalidatePath("/dashboard/agent")
    return true
}

export async function readComparison(policyId: string) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles) || !z.string().min(1).max(128).safeParse(policyId).success ||
        !(await resolveAgentEntitlements(dbUser.id)).isPaid) return "blocked"
    const policy = await db.policy.findFirst({
        where: { ...await visibleRenewalPolicies(dbUser), id: policyId },
        select: { documents: reviewDocuments },
    })
    if (!policy) return "blocked"
    const { PolicyAnalysisOrchestratorService } = await import("@/lib/services/analysis/policy-analysis-orchestrator.service")
    const service = new PolicyAnalysisOrchestratorService()
    for (const doc of unreadTerms(policy.documents)) {
        if (!(await getPolicyAccess(policyId, dbUser)).canAnalyze ||
            !(await canAgentTriggerManualAnalysis(dbUser.id, dbUser.roles)).allowed) return "blocked"
        const result = await service.extractBasicSummary(policyId, dbUser.id, { documentId: doc.id })
        if (result.status !== "completed") return result.reason === "ai_consent_missing" ? "consent" : "blocked"
    }
    revalidatePath("/renewals/review")
    return "completed"
}
