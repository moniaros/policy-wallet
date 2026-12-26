"use server"

import { createHash } from "crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { BUSINESS_KIND, businessPlanSchema, scenarioKey } from "@/lib/agent/business-test"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

const planInput = businessPlanSchema.omit({ kind: true })
const taskId = (userId: string, key: string) => "business_" + createHash("sha256").update(JSON.stringify([userId, key])).digest("hex")

/** Keeps what the advisor will do if the event happens, and brings it back on its date. */
export async function saveBusinessPlan(input: z.input<typeof planInput>) {
    const parsed = planInput.safeParse(input)
    if (!parsed.success) return { success: false as const }
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || !isAgentRole(auth.dbUser.roles)) return { success: false as const }
    const userId = auth.dbUser.id
    const plan = parsed.data
    const key = scenarioKey(plan.scenario)
    const details = { ...plan, kind: BUSINESS_KIND }
    const copy = advisorRiskCopy[resolveUserLanguage(auth.dbUser.preferredLanguage)].business
    const id = taskId(userId, key)
    const dueDate = plan.due && !plan.done ? new Date(plan.due) : null
    await db.$transaction([
        db.reviewEntry.upsert({
            where: { userId_kind_key: { userId, kind: BUSINESS_KIND, key } },
            create: { userId, kind: BUSINESS_KIND, key, details },
            update: { details },
        }),
        dueDate
            ? db.userTask.upsert({
                where: { id },
                create: { id, userId, creatorUserId: userId, type: "reminder", title: copy.task, actionLabel: copy.taskOpen, actionUrl: "/insights/business#plans", dueDate },
                update: { dueDate, status: "pending", completedAt: null },
            })
            : db.userTask.deleteMany({ where: { id, userId } }),
    ])
    revalidatePath("/insights/business")
    revalidatePath("/tasks")
    return { success: true as const }
}

export async function removeBusinessPlan(entryId: string) {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || typeof entryId !== "string") return { success: false as const }
    const userId = auth.dbUser.id
    const entry = await db.reviewEntry.findFirst({ where: { id: entryId, userId, kind: BUSINESS_KIND }, select: { id: true, key: true } })
    if (!entry) return { success: false as const }
    await db.$transaction([
        db.reviewEntry.deleteMany({ where: { id: entry.id, userId } }),
        db.userTask.deleteMany({ where: { id: taskId(userId, entry.key), userId } }),
    ])
    revalidatePath("/insights/business")
    revalidatePath("/tasks")
    return { success: true as const }
}
