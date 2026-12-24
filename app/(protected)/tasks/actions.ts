"use server"

import { currentTaskLabels } from "@/lib/agent/review-tasks"
import { currentRenewalTasks } from "@/lib/agent/renewal-tasks"
import { isAgentRole } from "@/lib/auth/require-agent"
import { questionnaireProgress } from "@/lib/questionnaires/progress"
import { questionnaireTitle } from "@/lib/questionnaires/presentation"

import { taskLink } from "@/lib/tasks/task-link"
import { LIVE_SENDER_SELECT, senderStillAdvises } from "@/lib/questionnaires/live-sender"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { getTranslations } from "@/lib/i18n"
import { notifyCounterparty } from "@/lib/notifications"
import { refreshProtectionScore } from "@/lib/services/gap-engine"
import type { QuestionnaireAnswers } from "@/types/questionnaire"
import {
    mapAnswersToProfile,
    type MappableQuestion,
} from "@/lib/services/questionnaire/profile-mapping"
import {
    applyFactWrites,
    existingFacts,
    factWritesFrom,
    profileFactData,
} from "@/lib/services/protection-profile/fact-writes"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

export type ActionItem = {
    id: string
    source: 'questionnaire' | 'task'
    type: 'questionnaire' | 'renewal' | 'reminder' | 'request' | 'recommendation' | 'general'
    title: string
    description?: string
    priority: 'high' | 'medium' | 'low'
    status: 'pending'
    createdAt: Date
    dueDate?: Date
    actionLabel?: string
    actionUrl?: string
    /** The client's number on a renewal task. */
    phone?: string
    metadata?: any // Original object or extra data
}

export async function getPendingActionItems(): Promise<ActionItem[]> {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return []

    const userId = authResult.dbUser.id
    // Named `tr` (not `t`) because the generic-task loop below binds `t` to the task row.
    const tr = getTranslations(resolveUserLanguage(authResult.dbUser.preferredLanguage))

    // 1. Fetch Pending Questionnaires
    const questionnaires = (await db.questionnaireInstance.findMany({
        where: {
            sentToUserId: userId,
            status: 'pending'
        },
        include: {
            template: true,
            relationship: LIVE_SENDER_SELECT.relationship,
            sender: {
                select: {
                    name: true,
                    image: true
                }
            }
        },
        orderBy: { sentAt: 'desc' }
    })).filter(senderStillAdvises)

    // 2. Fetch Pending UserTasks
    // Note: Use 'findMany' with 'as any' if types aren't generated yet, 
    // or rely on the fact that we ran `db push` (or will run it)
    const tasks = await (db as any).userTask.findMany({
        where: {
            userId: userId,
            status: 'pending'
        },
        include: {
            creator: {
                select: {
                    name: true,
                    image: true
                }
            }
        },
        orderBy: { priority: 'asc' } // High priority first? 'high' < 'low' alphabetically? 
        // We handle sorting in code or rely on creating Date. 
        // Let's sort by createdAt desc for now in DB
    })

    const items: ActionItem[] = []

    // Map Questionnaires
    questionnaires.forEach((q: any) => {
        items.push({
            id: q.id,
            source: 'questionnaire',
            type: 'questionnaire',
            title: questionnaireTitle(q.template, authResult.dbUser.preferredLanguage),
            description: tr.tasks.questionnaireFrom.replace('{name}', q.sender.name),
            priority: 'high', // Questionnaires are always important
            status: 'pending',
            createdAt: q.sentAt,
            actionLabel: tr.tasks.startAssessment,
            actionUrl: `/tasks/${q.id}`,
            metadata: {
                senderName: q.sender.name,
                senderImage: q.sender.image,
                lineOfBusiness: q.template.lineOfBusiness
            }
        })
    })

    // Map Generic Tasks
    const labels = await currentTaskLabels(authResult.dbUser, tasks)
    const language = resolveUserLanguage(authResult.dbUser.preferredLanguage)
    const renewals = isAgentRole(authResult.dbUser.roles)
        ? await currentRenewalTasks(authResult.dbUser, tasks, language)
        : null
    tasks.forEach((t: any) => {
        const renewal = renewals?.get(t.id)
        if (renewals && t.type === "renewal" && !renewal) return
        if (t.type === "renewal_review" && !labels.has(t.id)) return
        items.push({
            id: t.id,
            source: 'task',
            type: t.type as any,
            title: renewal?.title ?? t.title,
            description: renewal?.description || labels.get(t.id) || t.description || undefined,
            priority: renewal?.priority ?? (t.priority as any),
            status: 'pending',
            createdAt: t.createdAt,
            dueDate: renewal?.dueDate || t.dueDate || undefined,
            actionLabel: t.actionLabel || tr.tasks.markAsDone,
            // Rows written before the write side checked may still hold an outside link.
            actionUrl: renewal?.href || taskLink(t.actionUrl, t.creatorUserId === t.userId) || undefined,
            phone: renewal?.customerPhone || undefined,
            metadata: {
                creatorName: t.creator?.name,
                creatorImage: t.creator?.image,
            }
        })
    })

    // Sort: High priority first, then by date (newest first)
    const priorityWeight: Record<string, number> = { 'high': 3, 'medium': 2, 'low': 1 }

    return items.sort((a, b) => {
        const pA = priorityWeight[a.priority] || 0
        const pB = priorityWeight[b.priority] || 0
        if (pA !== pB) return pB - pA // Higher priority first
        return b.createdAt.getTime() - a.createdAt.getTime() // Newest first
    })
}

export async function submitQuestionnaireResponse(instanceId: string, answers: QuestionnaireAnswers) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) throw new Error("Unauthorized")
    const userId = authResult.dbUser.id

    // Only the instance's intended recipient may answer it — an instance id
    // alone must not let any authenticated user submit/complete someone else's
    // questionnaire.
    const instance = await db.questionnaireInstance.findUnique({
        where: { id: instanceId },
        select: {
            sentToUserId: true,
            ...LIVE_SENDER_SELECT,
            template: { select: { name: true, questions: true } },
        },
    })
    if (!instance) throw new Error("Questionnaire not found")
    if (instance.sentToUserId !== userId) throw new Error("Unauthorized")
    if (!senderStillAdvises(instance)) throw new Error("Questionnaire not found")

    const fields = instance.template.questions
    if (!Array.isArray(fields) || !questionnaireProgress(fields as unknown as MappableQuestion[], answers).canSubmit) {
        throw new Error("Incomplete questionnaire")
    }

    // Map answers onto the risk profile the Protection Score is computed from.
    // Only the recipient can reach this line, so these are the client's own
    // declarations — the advisor asked, the client answered. Pure + validated;
    // anything unmapped or invalid is dropped rather than guessed at.
    const { updates: profileUpdates, applied: appliedProfileFields } = mapAnswersToProfile(
        (instance.template.questions as unknown as MappableQuestion[]) ?? [],
        answers
    )

    // A declared "no" and an untouched default are the same stored value, so
    // the question having been ASKED must be recorded or a completed
    // questionnaire cannot move the assessment. Read outside the transaction —
    // the answered union is monotonic, so the worst a lost race can do is omit
    // a field until the next submission, and the transaction stays at its
    // three writes. The person's own answers are exact and newer than whatever
    // is stored, so under the one precedence rule (fact-writes.ts) they
    // replace it, as they always did.
    const existingProfile = appliedProfileFields.length > 0
        ? await db.policyholderProfile.findUnique({ where: { userId } })
        : null
    const facts = profileFactData(
        applyFactWrites({
            existing: existingFacts(existingProfile as Record<string, unknown> | null),
            writes: factWritesFrom(profileUpdates as Record<string, unknown>, {
                source: "questionnaire",
                precision: "exact",
            }),
            now: new Date(),
        })
    )

    // Atomically record the response, complete the instance, and apply the
    // profile patch — a profile written without its response would be an
    // unattributable claim about the client.
    const { responseId } = await db.$transaction(async (tx) => {
        const response = await tx.questionnaireResponse.create({
            data: { instanceId, userId, answers },
        })
        await tx.questionnaireInstance.update({
            where: { id: instanceId, sentToUserId: userId, status: 'pending' },
            data: { status: 'completed', completedAt: new Date() },
        })
        if (appliedProfileFields.length > 0) {
            await tx.policyholderProfile.upsert({
                where: { userId },
                create: { userId, ...facts },
                update: { ...facts },
            })
        }
        return { responseId: response.id }
    })

    revalidatePath("/tasks")
    revalidatePath("/wallet")

    // Break the silent handoff: tell the agent who sent it that it was answered
    // (they had no way to know their questionnaire came back).
    // Through the identity module: a raw `.name` puts a fixture token in front of an advisor.
    const customerName = displayPersonName(authResult.dbUser.name) || authResult.dbUser.email || 'A client'
    await notifyCounterparty({
        userId: instance.sentByUserId,
        eventType: "questionnaire_completed",
        title: {
            el: "Ο πελάτης συμπλήρωσε το ερωτηματολόγιο",
            en: "Your client completed the questionnaire",
        },
        message: {
            el: `${customerName} απάντησε στο «${instance.template.name}».`,
            en: `${customerName} answered "${instance.template.name}".`,
        },
        relatedObjectType: "customer",
        relatedObjectId: instance.sentToUserId,
    })

    // Recompute the risk assessment against the profile just written. Answers
    // that map to risk fields MOVE the assessment — before F-01 they reached
    // nothing, so an advisor could send a questionnaire, get it back, and watch
    // the assessment sit exactly where it was. The recompute is kept; the score
    // VALUE is no longer returned, because no customer surface may render it
    // (removed Aug 2026 — PW-MOBILE-TRANSFORM-01, H-001).
    try {
        await refreshProtectionScore(userId)
    } catch {
        // ignore — the recompute must not fail the submission
    }

    return {
        success: true,
        responseId,
        /** Risk-profile fields this submission updated; [] when none mapped. */
        profileFieldsUpdated: appliedProfileFields,
    }
}
