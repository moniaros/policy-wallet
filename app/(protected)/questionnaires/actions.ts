"use server"

import { questionnaireTitle } from "@/lib/questionnaires/presentation"
import { addressAsName } from "@/lib/identity/synthetic-email"

import { LIVE_SENDER_SELECT, senderStillAdvises } from "@/lib/questionnaires/live-sender"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { isAgentRole } from "@/lib/auth/require-agent"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { answerFlags, answerText } from "@/lib/questionnaires/answer-view"
import { cleanTemplateInput, type TemplateInput, type TemplateQuestion } from "@/lib/questionnaires/template-input"

// ── Types ──

export interface TemplateData {
    id: string
    name: string
    lineOfBusiness: string
    questions: TemplateQuestion[]
    isSystem: boolean
    isActive: boolean
    instanceCount: number
    createdAt: string
}

export interface InstanceData {
    id: string
    templateName: string
    customerId: string
    customerName: string
    status: string
    sentAt: string
    completedAt: string | null
    responseCount: number
}

// ── Template CRUD ──

export async function getTemplates(): Promise<TemplateData[]> {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return []

    const templates = await db.questionnaireTemplate.findMany({
        where: {
            OR: [
                { isSystem: true },
                { createdByUserId: dbUser.id },
            ],
            isActive: true,
        },
        include: {
            // The caller's own sends: a shared template must not show how often others use it.
            _count: { select: { instances: { where: { sentByUserId: dbUser.id } } } },
        },
        orderBy: [{ isSystem: "desc" }, { createdAt: "desc" }],
    })

    return templates.map((t) => ({
        id: t.id,
        name: t.name,
        lineOfBusiness: t.lineOfBusiness,
        questions: t.questions as unknown as TemplateQuestion[],
        isSystem: t.isSystem,
        isActive: t.isActive,
        instanceCount: t._count.instances,
        createdAt: t.createdAt.toISOString(),
    }))
}

export async function createTemplate(input: TemplateInput) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return { error: "UNAUTHORIZED" }

    const parsed = cleanTemplateInput(input)
    if (!parsed.ok) return { error: parsed.error }
    const { data } = parsed

    // Enforce the tier cap on custom templates (agent_free = 0, Starter = 5,
    // Pro/Agency = unlimited). Was previously unenforced — free agents could
    // create unlimited templates despite a cap of 0.
    const { questionnaireTemplates: cap } = (await resolveAgentEntitlements(dbUser.id)).limits
    if (cap !== null) {
        const existing = await db.questionnaireTemplate.count({
            // A deleted template is only deactivated; it no longer takes a place.
            where: { createdByUserId: dbUser.id, isSystem: false, isActive: true },
        })
        if (existing >= cap) {
            return cap === 0 ? { error: "PLAN_NONE" } : { error: "PLAN_LIMIT", limit: cap }
        }
    }

    await db.questionnaireTemplate.create({
        data: {
            name: data.name,
            lineOfBusiness: data.lineOfBusiness,
            questions: data.questions as any,
            isSystem: false,
            createdByUserId: dbUser.id,
        },
    })

    revalidatePath("/questionnaires")
    return { success: true }
}

export async function updateTemplate(
    templateId: string,
    input: TemplateInput
) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return { error: "UNAUTHORIZED" }

    const parsed = cleanTemplateInput(input)
    if (!parsed.ok) return { error: parsed.error }
    const { data } = parsed

    const template = await db.questionnaireTemplate.findUnique({ where: { id: templateId } })
    if (!template) return { error: "Template not found" }
    if (template.isSystem) return { error: "Cannot edit system templates" }
    if (template.createdByUserId !== dbUser.id) return { error: "Permission denied" }

    await db.questionnaireTemplate.update({
        where: { id: templateId },
        data: {
            name: data.name,
            lineOfBusiness: data.lineOfBusiness,
            questions: data.questions as any,
            version: { increment: 1 },
        },
    })

    revalidatePath("/questionnaires")
    return { success: true }
}

export async function deleteTemplate(templateId: string) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return { error: "UNAUTHORIZED" }

    const template = await db.questionnaireTemplate.findUnique({ where: { id: templateId } })
    if (!template) return { error: "Template not found" }
    if (template.isSystem) return { error: "Cannot delete system templates" }
    if (template.createdByUserId !== dbUser.id) return { error: "Permission denied" }

    // Soft delete — just deactivate
    await db.questionnaireTemplate.update({
        where: { id: templateId },
        data: { isActive: false },
    })

    revalidatePath("/questionnaires")
    return { success: true }
}

// ── Instance tracking ──

export async function getSentQuestionnaires(): Promise<InstanceData[]> {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return []

    const instances = await db.questionnaireInstance.findMany({
        where: { sentByUserId: dbUser.id },
        include: {
            template: { select: { id: true, name: true, isSystem: true } },
            relationship: LIVE_SENDER_SELECT.relationship,
            receiver: { select: { id: true, name: true, email: true } },
            // The count only: answers can hold health details, so they are read
            // when one questionnaire is opened, not for the whole list.
            _count: { select: { responses: true } },
        },
        orderBy: { sentAt: "desc" },
        take: 50,
    })

    return instances.filter(senderStillAdvises).map((i) => ({
        id: i.id,
        templateName: questionnaireTitle(i.template, dbUser.preferredLanguage),
        customerId: i.receiver.id,
        customerName: i.receiver.name || addressAsName(i.receiver.email),
        status: i.status,
        sentAt: i.sentAt.toISOString(),
        completedAt: i.completedAt?.toISOString() || null,
        responseCount: i._count.responses,
    }))
}

/**
 * Answers are stored as a Json OBJECT. One writer (the v1 API route) used to
 * `JSON.stringify` them first, so those rows hold a Json *string* — and casting
 * that to a record made the answer view iterate the string character by
 * character. The writer is fixed; this keeps the pre-existing rows readable.
 */
function normalizeStoredAnswers(raw: unknown): Record<string, unknown> | null {
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        return raw as Record<string, unknown>
    }
    if (typeof raw === "string") {
        try {
            const parsed = JSON.parse(raw)
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? (parsed as Record<string, unknown>)
                : null
        } catch {
            return null
        }
    }
    return null
}

// ── Reading a response ──

/**
 * What the client answered, which «Yes» answers an advisor will want to ask
 * about, and the lines with no policy this advisor can see. It restates and
 * concludes nothing; no model is involved.
 */
export async function analyzeQuestionnaireResponse(instanceId: string) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) return { error: "Permission denied" }

    const instance = await db.questionnaireInstance.findUnique({
        where: { id: instanceId },
        include: {
            template: true,
            receiver: { select: { name: true, email: true } },
            responses: { orderBy: { submittedAt: "desc" }, take: 1 },
            relationship: { select: { policyholderUserId: true, agentUserId: true, status: true } },
        },
    })

    if (!instance) return { error: "Instance not found" }
    if (instance.sentByUserId !== dbUser.id || !senderStillAdvises(instance)) return { error: "Permission denied" }
    if (instance.responses.length === 0) return { error: "No responses yet" }

    const questions = instance.template.questions as unknown as TemplateQuestion[]
    const answers = normalizeStoredAnswers(instance.responses[0].answers) ?? {}

    const { analyzePortfolioGaps } = await import("@/lib/services/cross-sell.service")

    // Get customer's existing LoB — ONLY from policies this agent may see.
    // The unscoped query read the customer's entire portfolio; the complement
    // ("missing lines") let the agent infer holdings the customer never shared.
    const { getAgentPolicyVisibilityWhere } = await import("@/lib/agent-visibility")
    const customerPolicies = await db.policy.findMany({
        where: {
            ownerUserId: instance.relationship.policyholderUserId,
            ...(await getAgentPolicyVisibilityWhere(dbUser.id)),
        },
        select: { lineOfBusiness: true },
    })
    const existingLobs = [...new Set(customerPolicies.map((p) => p.lineOfBusiness.toLowerCase()))]
    const missingLines = analyzePortfolioGaps(existingLobs)

    return {
        customerName: instance.receiver.name || addressAsName(instance.receiver.email),
        templateName: questionnaireTitle(instance.template, dbUser.preferredLanguage),
        answers: questions.map((q) => ({
            question: { el: q.labelEl || q.label, en: q.label },
            answer: answerText(q, answers[q.id]),
        })),
        flags: answerFlags(questions, answers),
        // Not "missing cover": the client may hold policies they have not shared.
        linesWithoutPolicy: missingLines.map((line) => ({ el: line.label.el, en: line.label.en })),
    }
}
