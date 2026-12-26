"use server"

import { createHash } from "crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { isAgentRole } from "@/lib/auth/require-agent"
import { liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { DECISION_KIND, FIGURES_KIND, decisionSchema, entryKey, figuresSchema } from "@/lib/risk/decisions"
import { RISK_CATALOG } from "@/lib/services/gap-engine/risk-catalog"

const id = z.string().min(1).max(128)
const target = z.object({ customerId: id.optional(), riskId: z.string().refine((r) => RISK_CATALOG.some((risk) => risk.id === r)) })
const decisionInput = target.extend({ decision: decisionSchema.omit({ kind: true, risk: true }) })
const figuresInput = z.object({ customerId: id.optional(), figures: figuresSchema.omit({ kind: true }) })

type SignedIn = NonNullable<Awaited<ReturnType<typeof getAuthenticatedUserOrNull>>>

/**
 * Who writes, and about whom. The writer always comes from the session; naming a
 * client works only for an advisor whose relationship with them is alive.
 */
async function writer({ dbUser }: SignedIn, customerId: string | undefined) {
    if (!customerId || customerId === dbUser.id) return { userId: dbUser.id, subjectId: dbUser.id, language: resolveUserLanguage(dbUser.preferredLanguage) }
    if (!isAgentRole(dbUser.roles)) return null
    const relationship = await db.customerRelationship.findFirst({
        where: { ...liveAgentRelationshipsWhere(dbUser.id), policyholderUserId: customerId },
        select: { id: true },
    })
    return relationship ? { userId: dbUser.id, subjectId: customerId, language: resolveUserLanguage(dbUser.preferredLanguage) } : null
}

const pagesOf = (userId: string, subjectId: string) => (userId === subjectId ? "/protection/plan" : `/customers/${subjectId}/risk`)
const taskId = (userId: string, subjectId: string, riskId: string) =>
    "risk_" + createHash("sha256").update(JSON.stringify([userId, subjectId, riskId])).digest("hex")

export async function saveRiskDecision(input: z.input<typeof decisionInput>) {
    const parsed = decisionInput.safeParse(input)
    if (!parsed.success) return { success: false as const }
    const { customerId, riskId, decision } = parsed.data
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false as const }
    const who = await writer(auth, customerId)
    if (!who) return { success: false as const }
    const { userId, subjectId } = who
    const key = entryKey(riskId, subjectId, userId)
    const details = { ...decision, kind: DECISION_KIND, risk: riskId }
    const recipientId = subjectId === userId ? null : subjectId
    const reminder = taskId(userId, subjectId, riskId)
    const page = pagesOf(userId, subjectId)
    const copy = riskToolsCopy[who.language].task
    const dueDate = decision.due && !decision.done ? new Date(decision.due) : null

    await db.$transaction([
        db.reviewEntry.upsert({
            where: { userId_kind_key: { userId, kind: DECISION_KIND, key } },
            create: { userId, recipientId, kind: DECISION_KIND, key, details },
            update: { details },
        }),
        // The review date is a promise only if something brings it back. No client
        // or risk name in the task: it opens the plan, which checks who may read it.
        dueDate
            ? db.userTask.upsert({
                where: { id: reminder },
                create: { id: reminder, userId, creatorUserId: userId, type: "reminder", title: copy.title, actionLabel: copy.open, actionUrl: `${page}#${riskId}`, dueDate },
                update: { dueDate, status: "pending", completedAt: null },
            })
            : db.userTask.deleteMany({ where: { id: reminder, userId } }),
    ])
    revalidatePath(page)
    revalidatePath("/tasks")
    revalidatePath("/recommendations")
    return { success: true as const }
}

export async function clearRiskDecision(input: z.input<typeof target>) {
    const parsed = target.safeParse(input)
    if (!parsed.success) return { success: false as const }
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false as const }
    const who = await writer(auth, parsed.data.customerId)
    if (!who) return { success: false as const }
    const { userId, subjectId } = who
    await db.$transaction([
        db.reviewEntry.deleteMany({ where: { userId, kind: DECISION_KIND, key: entryKey(parsed.data.riskId, subjectId, userId) } }),
        db.userTask.deleteMany({ where: { id: taskId(userId, subjectId, parsed.data.riskId), userId } }),
    ])
    revalidatePath(pagesOf(userId, subjectId))
    revalidatePath("/tasks")
    revalidatePath("/recommendations")
    return { success: true as const }
}

/** Keeps the figures typed in the loss test, for the next visit and the printed report. The profile is untouched. */
export async function saveLossFigures(input: z.input<typeof figuresInput>) {
    const parsed = figuresInput.safeParse(input)
    if (!parsed.success) return { success: false as const }
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false as const }
    const who = await writer(auth, parsed.data.customerId)
    if (!who) return { success: false as const }
    const { userId, subjectId } = who
    const key = entryKey("figures", subjectId, userId)
    const details = { ...parsed.data.figures, kind: FIGURES_KIND }
    await db.reviewEntry.upsert({
        where: { userId_kind_key: { userId, kind: FIGURES_KIND, key } },
        create: { userId, recipientId: subjectId === userId ? null : subjectId, kind: FIGURES_KIND, key, details },
        update: { details },
    })
    revalidatePath(pagesOf(userId, subjectId))
    revalidatePath("/protection/loss-test")
    return { success: true as const }
}
