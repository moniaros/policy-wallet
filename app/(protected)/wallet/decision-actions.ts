"use server"

import { createHash } from "crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { CLAIM_DECISION, RENEWAL_DECISION, claimDecisionSchema, renewalDecisionSchema, renewalKey } from "@/lib/decisions/records"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { getPolicyAccess } from "@/lib/policy-access"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { athensDate } from "@/lib/wellness/nudges"

const id = z.string().min(1).max(128)
const renewalInput = z.object({ policyId: id, decision: renewalDecisionSchema.omit({ kind: true }) })
const claimInput = z.object({ policyId: id, checkId: id.optional(), decision: claimDecisionSchema.omit({ kind: true }) })
const removal = z.object({ checkId: id })
const MAX_CHECKS = 50

type Result = { success: boolean }
const no: Result = { success: false }

const reminderId = (...parts: string[]) => "decision_" + createHash("sha256").update(JSON.stringify(parts)).digest("hex")

/** The day a decision comes back. No policy or insurer name in it: it opens the page that checks who may read. */
function reminder(taskId: string, userId: string, due: string | null, task: { title: string; open: string; url: string }) {
    return due
        ? db.userTask.upsert({
            where: { id: taskId },
            create: { id: taskId, userId, creatorUserId: userId, type: "reminder", title: task.title, actionLabel: task.open, actionUrl: task.url, dueDate: new Date(due) },
            update: { dueDate: new Date(due), status: "pending", completedAt: null },
        })
        : db.userTask.deleteMany({ where: { id: taskId, userId } })
}

function refresh(...paths: string[]) {
    for (const path of [...paths, "/dashboard", "/recommendations", "/review"]) revalidatePath(path)
}

/** Offers and the decision for the running term. Only the owner decides about their policy. */
export async function saveRenewalDecision(input: z.input<typeof renewalInput>): Promise<Result> {
    const parsed = renewalInput.safeParse(input)
    if (!parsed.success) return no
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return no
    const { policyId, decision } = parsed.data
    const userId = auth.dbUser.id
    if (!(await getPolicyAccess(policyId, { id: userId, roles: auth.dbUser.roles })).isOwner) return no
    const policy = await db.policy.findUnique({ where: { id: policyId }, select: { status: true, startDate: true, endDate: true, acordData: true } })
    const end = policy && resolvePolicyLifecycle(policy).endDate
    // Renewed or corrected meanwhile: this would be a decision about a term that is gone.
    if (!end || athensDate(end) !== decision.end) return no
    const key = renewalKey(policyId, decision.end)
    const details = { ...decision, kind: RENEWAL_DECISION }
    const copy = decisionCopy[resolveUserLanguage(auth.dbUser.preferredLanguage)].renewal
    await db.$transaction([
        db.reviewEntry.upsert({
            where: { userId_kind_key: { userId, kind: RENEWAL_DECISION, key } },
            create: { userId, policyId, kind: RENEWAL_DECISION, key, details },
            update: { details },
        }),
        reminder(reminderId(userId, RENEWAL_DECISION, key), userId, decision.due, { title: copy.taskTitle, open: copy.taskOpen, url: `/wallet/${policyId}/renewal` }),
    ])
    refresh(`/wallet/${policyId}`, "/wallet/year")
    return { success: true }
}

/** One damage and what was decided about it. Saving again with its id corrects it. */
export async function saveClaimDecision(input: z.input<typeof claimInput>): Promise<Result> {
    const parsed = claimInput.safeParse(input)
    if (!parsed.success) return no
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return no
    const { policyId, checkId, decision } = parsed.data
    const userId = auth.dbUser.id
    if (!(await getPolicyAccess(policyId, { id: userId, roles: auth.dbUser.roles })).isOwner) return no
    const details = { ...decision, kind: CLAIM_DECISION }
    let savedId = checkId
    if (checkId) {
        const changed = await db.reviewEntry.updateMany({ where: { id: checkId, userId, policyId, kind: CLAIM_DECISION }, data: { details } })
        if (changed.count === 0) return no
    } else {
        if ((await db.reviewEntry.count({ where: { userId, kind: CLAIM_DECISION } })) >= MAX_CHECKS) return no
        savedId = (await db.reviewEntry.create({ data: { userId, policyId, kind: CLAIM_DECISION, key: crypto.randomUUID(), details }, select: { id: true } })).id
    }
    const copy = decisionCopy[resolveUserLanguage(auth.dbUser.preferredLanguage)].claim
    await reminder(reminderId(userId, CLAIM_DECISION, savedId!), userId, decision.done ? null : decision.due, { title: copy.taskTitle, open: copy.taskOpen, url: "/incident/claim-check" })
    refresh("/incident/claim-check")
    return { success: true }
}

export async function removeClaimDecision(input: z.input<typeof removal>): Promise<Result> {
    const parsed = removal.safeParse(input)
    if (!parsed.success) return no
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return no
    const userId = auth.dbUser.id
    await db.$transaction([
        db.reviewEntry.deleteMany({ where: { id: parsed.data.checkId, userId, kind: CLAIM_DECISION } }),
        db.userTask.deleteMany({ where: { id: reminderId(userId, CLAIM_DECISION, parsed.data.checkId), userId } }),
    ])
    refresh("/incident/claim-check")
    return { success: true }
}
