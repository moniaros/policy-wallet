import { createHash } from "node:crypto"
import { getPolicyAccess } from "@/lib/policy-access"
import { ENDED_RELATIONSHIP_STATUSES, getAgentPolicyVisibilityWhere, relationshipEnded } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import type { Prisma } from "@prisma/client"
import { sendNotification } from "@/lib/notifications"

type AppRole = "admin" | "agent" | "policyholder"

export const OPEN_THREAD_STATUSES = ["open", "waiting_agent", "waiting_policyholder"] as const

type ThreadTransaction = {
    tx: Prisma.TransactionClient
    afterCommit: (send: () => Promise<void>) => void
}

type CreateThreadInput = {
    relationshipId: string
    initialMessage?: string
    /** Server-generated text stays a system event, separate from a person's own draft. */
    initialEvent?: string
    requestId?: string
    policyId?: string | null
    subject: string
    category?: "coverage_gap" | "document_request" | "renewal" | "questionnaire" | "general"
    priority?: "low" | "medium" | "high"
    assignedToUserId?: string | null
    linkedOpportunityId?: string | null
    linkedQuestionnaireInstanceId?: string | null
    linkedGapInstanceId?: string | null
}

type CreateActionInput = {
    title: string
    description?: string
    assigneeUserId: string
    dueDate?: string
}

function parseRoles(rolesRaw: string): AppRole[] {
    return rolesRaw
        .split(",")
        .map((role) => role.trim())
        .filter((role): role is AppRole => role === "admin" || role === "agent" || role === "policyholder")
}

function statusWaitingFor(role: "agent" | "policyholder") {
    return role === "agent" ? "waiting_agent" : "waiting_policyholder"
}

export class CollaborationService {
    async assertThreadAccess(userId: string, rolesRaw: string, threadId: string) {
        const roles = parseRoles(rolesRaw)
        const thread = await db.collaborationThread.findUnique({
            where: { id: threadId },
            include: {
                relationship: true,
                participants: true,
            },
        })

        if (!thread) return null
        if (roles.includes("admin")) return thread

        const isParticipant = thread.participants.some((p) => p.userId === userId)
        const inRelationship =
            thread.relationship.agentUserId === userId || thread.relationship.policyholderUserId === userId

        if (!isParticipant && !inRelationship) return null
        // An old thread/participant record must not outlive the agent's authority.
        if (userId !== thread.relationship.policyholderUserId) {
            if (ENDED_RELATIONSHIP_STATUSES.includes(thread.relationship.status as any)) return null
            if (thread.policyId) {
                const access = await getPolicyAccess(thread.policyId, { id: userId, roles: rolesRaw })
                if (!access.canRead) return null
            }
        }
        return thread
    }

    async listThreads(userId: string, rolesRaw: string, filters: {
        relationshipId?: string
        policyId?: string
        status?: string
        category?: string
        limit?: number
    }) {
        const roles = parseRoles(rolesRaw)
        const where: any = {
            ...(filters.relationshipId ? { relationshipId: filters.relationshipId } : {}),
            ...(filters.policyId ? { policyId: filters.policyId } : {}),
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.category ? { category: filters.category } : {}),
        }

        if (!roles.includes("admin")) {
            where.OR = [
                { relationship: { agentUserId: userId } },
                { relationship: { policyholderUserId: userId } },
                { participants: { some: { userId } } },
            ]
        }

        if (roles.includes('agent') && !roles.includes('admin')) {
            const visible = await getAgentPolicyVisibilityWhere(userId)
            where.AND = [{ OR: [
                { relationship: { policyholderUserId: userId } },
                { relationship: { status: { notIn: [...ENDED_RELATIONSHIP_STATUSES] } }, OR: [{ policyId: null }, { policy: visible }] },
            ] }]
        }

        const threads = await db.collaborationThread.findMany({
            where,
            include: {
                createdBy: { select: { id: true, name: true, email: true } },
                assignedTo: { select: { id: true, name: true, email: true } },
                relationship: {
                    select: {
                        id: true,
                        agentUserId: true,
                        policyholderUserId: true,
                        agent: { select: { id: true, name: true, email: true } },
                        customer: { select: { id: true, name: true, email: true } },
                    },
                },
                messages: {
                    where: { isPrivate: false },
                    select: {
                        body: true,
                        createdAt: true,
                        senderUserId: true,
                    },
                    orderBy: { createdAt: "desc" },
                    take: 1,
                },
                _count: { select: { messages: true, actions: true } },
            },
            orderBy: [{ lastActivityAt: "desc" }],
            take: Math.min(filters.limit ?? 30, 100),
        })

        return threads.map((thread) => {
            const viewerRole: "agent" | "policyholder" | null =
                thread.relationship.agentUserId === userId
                    ? "agent"
                    : thread.relationship.policyholderUserId === userId
                        ? "policyholder"
                        : roles.includes("agent")
                            ? "agent"
                            : roles.includes("policyholder")
                                ? "policyholder"
                                : null

            const counterpart =
                viewerRole === "agent"
                    ? thread.relationship.customer
                    : thread.relationship.agent

            const clientName =
                counterpart?.name ||
                counterpart?.email ||
                "Unknown"

            const clientId =
                counterpart?.id ||
                (viewerRole === "agent"
                    ? thread.relationship.policyholderUserId
                    : thread.relationship.agentUserId)

            const lastMessage = thread.messages[0]?.body || undefined
            const isWaitingOnYou =
                (thread.status === "waiting_agent" && viewerRole === "agent") ||
                (thread.status === "waiting_policyholder" && viewerRole === "policyholder")

            const { messages, ...base } = thread
            return {
                ...base,
                clientName,
                clientId,
                unreadCount: 0,
                lastMessage,
                isWaitingOnYou,
            }
        })
    }

    async createThread(userId: string, rolesRaw: string, input: CreateThreadInput, scope?: ThreadTransaction) {
        const client = scope?.tx ?? db
        const roles = parseRoles(rolesRaw)
        const relationship = await client.customerRelationship.findUnique({
            where: { id: input.relationshipId },
        })
        if (!relationship) throw new Error("Relationship not found")
        if (ENDED_RELATIONSHIP_STATUSES.includes(relationship.status as any)) throw new Error("Relationship terminated")
        // An agent cannot open a thread at someone who never accepted the
        // relationship — agents create relationships unilaterally by typing an
        // email, and a thread makes the platform a message channel to any
        // registered address. Policyholder-initiated threads are fine at any
        // pre-termination status (it's their own agent they're contacting).
        if (
            relationship.agentUserId === userId &&
            relationship.policyholderUserId !== userId &&
            relationship.status !== "active"
        ) {
            throw new Error("Relationship not accepted yet")
        }

        const isAllowed =
            roles.includes("admin") ||
            relationship.agentUserId === userId ||
            relationship.policyholderUserId === userId
        if (!isAllowed) throw new Error("Forbidden")

        // A thread about a policy must not announce that policy to an advisor
        // who cannot already see it (the H-B2 disclosure rule, send side):
        // the policy must belong to this relationship's customer AND pass the
        // same visibility rule every agent-facing read uses.
        if (input.policyId) {
            const visible = await client.policy.findFirst({
                where: {
                    id: input.policyId,
                    ownerUserId: relationship.policyholderUserId,
                    ...(await getAgentPolicyVisibilityWhere(relationship.agentUserId, client)),
                },
                select: { id: true },
            })
            if (!visible) throw new Error("Policy not visible to this advisor")
        }

        // The notified/emailed recipient must be a party to the relationship —
        // never an arbitrary user id from the caller. Without this clamp, a
        // caller in one relationship could direct a platform-authored email
        // (with an attacker-chosen subject) at any registered address.
        const counterparty =
            relationship.agentUserId === userId ? relationship.policyholderUserId : relationship.agentUserId
        const assignedToUserId =
            input.assignedToUserId === relationship.agentUserId ||
            input.assignedToUserId === relationship.policyholderUserId
                ? input.assignedToUserId
                : counterparty

        // A caller-generated request id makes retries of the reviewed draft idempotent.
        // It is namespaced by the authenticated sender, never by a supplied user id.
        const requestThreadId = input.requestId ? `draft-${createHash("sha256").update(`${userId}:${input.requestId}`).digest("hex")}` : undefined
        if (requestThreadId) {
            const existing = await client.collaborationThread.findUnique({ where: { id: requestThreadId }, include: { messages: { where: { messageType: "comment" }, orderBy: { createdAt: "asc" }, take: 1 } } })
            if (existing) {
                if (existing.createdByUserId !== userId || existing.relationshipId !== input.relationshipId) throw new Error("Forbidden")
                if (existing.subject !== input.subject || (existing.policyId ?? null) !== (input.policyId ?? null) || (existing.messages[0]?.body ?? null) !== (input.initialMessage ?? null)) throw new Error("Request content changed")
                return existing
            }
        }
        const thread = await client.collaborationThread.create({
            data: {
                ...(requestThreadId ? { id: requestThreadId } : {}),
                relationshipId: input.relationshipId,
                policyId: input.policyId || null,
                subject: input.subject,
                category: input.category || "general",
                status: "open",
                priority: input.priority || "medium",
                createdByUserId: userId,
                assignedToUserId,
                linkedOpportunityId: input.linkedOpportunityId || null,
                linkedQuestionnaireInstanceId: input.linkedQuestionnaireInstanceId || null,
                linkedGapInstanceId: input.linkedGapInstanceId || null,
                participants: {
                    create: [
                        { userId: relationship.agentUserId, role: "agent" },
                        { userId: relationship.policyholderUserId, role: "policyholder" },
                    ],
                },
                messages: {
                    create: {
                        senderUserId: userId,
                        messageType: input.initialMessage ? "comment" : "system_event",
                        body: input.initialMessage || input.initialEvent || "Thread created",
                        metadata: { source: input.initialMessage ? "reviewed_draft" : input.initialEvent ? "automation" : "thread_create" },
                    },
                },
            },
            include: {
                relationship: true,
            },
        }).catch(async (error: { code?: string }) => {
            if (error.code !== 'P2002' || !requestThreadId) throw error
            const existing = await client.collaborationThread.findUnique({ where: { id: requestThreadId }, include: { relationship: true, messages: { where: { messageType: 'comment' }, orderBy: { createdAt: 'asc' }, take: 1 } } })
            if (!existing || existing.createdByUserId !== userId || existing.relationshipId !== input.relationshipId || existing.subject !== input.subject || (existing.policyId ?? null) !== (input.policyId ?? null) || (existing.messages[0]?.body ?? null) !== (input.initialMessage ?? null)) throw new Error('Request content changed')
            return existing
        })

        if (assignedToUserId) {
            const notify = () => this.notifyCollabParticipant({
                recipientId: assignedToUserId,
                eventType: "collaboration_thread_assigned",
                dedupeKey: requestThreadId ? `${requestThreadId}:assigned` : undefined,
                title: { el: "Νέα συζήτηση", en: "New conversation" },
                message: thread.subject,
                relatedObjectId: thread.id,
            })
            if (scope) scope.afterCommit(notify)
            else await notify()
        }

        return thread
    }

    async getThreadDetail(userId: string, rolesRaw: string, threadId: string) {
        const thread = await this.assertThreadAccess(userId, rolesRaw, threadId)
        if (!thread) return null

        // Agent-only private notes must never leave the server for the
        // policyholder. Filtering used to live only in the browser
        // (CollaborationTimeline), so the raw API/RSC payload leaked them.
        const roles = parseRoles(rolesRaw)
        const isPrivileged = roles.includes("admin") || thread.relationship.agentUserId === userId

        return db.collaborationThread.findUnique({
            where: { id: threadId },
            include: {
                relationship: true,
                createdBy: { select: { id: true, name: true, email: true } },
                assignedTo: { select: { id: true, name: true, email: true } },
                participants: {
                    include: { user: { select: { id: true, name: true, email: true } } },
                },
                messages: {
                    ...(isPrivileged ? {} : { where: { isPrivate: false } }),
                    include: { sender: { select: { id: true, name: true, email: true } } },
                    orderBy: { createdAt: "asc" },
                },
                actions: {
                    include: { assignee: { select: { id: true, name: true, email: true } } },
                    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
                },
            },
        })
    }

    /**
     * @param isPrivate Agent-only internal note, hidden from the policyholder by
     *   the `isPrivate: false` filter in getThreadDetail. Only the thread's agent
     *   may set it — a policyholder-authored "private" note would be hidden from
     *   the very advisor the thread exists to reach.
     */
    async addMessage(
        userId: string,
        rolesRaw: string,
        threadId: string,
        body: string,
        isPrivate = false
    ) {
        const thread = await this.assertThreadAccess(userId, rolesRaw, threadId)
        if (!thread) throw new Error("Forbidden")

        const senderRole = thread.relationship.agentUserId === userId ? "agent" : "policyholder"
        const newStatus = statusWaitingFor(senderRole === "agent" ? "policyholder" : "agent")
        const recipientId = senderRole === "agent" ? thread.relationship.policyholderUserId : thread.relationship.agentUserId

        // Fail CLOSED. Storing a note the author marked private as a public
        // message is the exact defect this parameter fixes, so a non-agent
        // asking for privacy is refused outright rather than quietly downgraded.
        if (isPrivate && senderRole !== "agent") throw new Error("Forbidden")

        const message = await db.collaborationMessage.create({
            data: {
                threadId,
                senderUserId: userId,
                body,
                messageType: "comment",
                isPrivate,
            },
        })

        // A private note is the advisor talking to themselves: it must not move
        // the thread to "waiting for the policyholder" (that is a promise to the
        // client that a reply is owed) — only touch activity.
        await db.collaborationThread.update({
            where: { id: threadId },
            data: {
                ...(isPrivate
                    ? {}
                    : {
                        status:
                            thread.status === "resolved" || thread.status === "closed"
                                ? thread.status
                                : newStatus,
                    }),
                lastActivityAt: new Date(),
            },
        })

        // ...and must not notify them. The notification body carries the first
        // 140 characters of the message, so sending it would have leaked the
        // private note's own contents to the person it was hidden from.
        // Nor does an advisor whose relationship has ended: the customer may
        // still write in the old thread, and the notice carries their words.
        const recipientStillThere = recipientId === thread.relationship.policyholderUserId || !relationshipEnded(thread.relationship.status)
        if (!isPrivate && recipientStillThere) {
            await this.notifyCollabParticipant({
                recipientId,
                eventType: "collaboration_message",
                title: { el: "Νέο μήνυμα", en: "New message" },
                message: body.slice(0, 140),
                relatedObjectId: thread.id,
            })
        }

        return message
    }

    async addAction(userId: string, rolesRaw: string, threadId: string, input: CreateActionInput) {
        const thread = await this.assertThreadAccess(userId, rolesRaw, threadId)
        if (!thread) throw new Error("Forbidden")

        // The assignee (who receives an email + notification) must be a party to
        // the thread — not an arbitrary user id from the caller.
        const allowedAssignees = new Set<string>([
            thread.relationship.agentUserId,
            thread.relationship.policyholderUserId,
            ...thread.participants.map((p) => p.userId),
        ])
        if (!allowedAssignees.has(input.assigneeUserId)) {
            throw new Error("Invalid assignee")
        }

        const action = await db.collaborationAction.create({
            data: {
                threadId,
                title: input.title,
                description: input.description,
                assigneeUserId: input.assigneeUserId,
                dueDate: input.dueDate ? new Date(input.dueDate) : null,
                status: "pending",
            },
        })

        await db.collaborationThread.update({
            where: { id: threadId },
            data: {
                lastActivityAt: new Date(),
                status: "open",
            },
        })

        await this.notifyCollabParticipant({
            recipientId: input.assigneeUserId,
            eventType: "collaboration_action_assigned",
            title: { el: "Νέα ενέργεια", en: "New action" },
            message: input.title,
            relatedObjectId: thread.id,
        })

        return action
    }

    /**
     * Collaboration notifications reach whichever party did NOT act — in an
     * advisor↔policyholder thread that is often the policyholder — so the title
     * must be in THAT recipient's language. sendNotification resolves the { el,
     * en } title to the recipient's preferred language (Greek default) and writes
     * both the in-app record and the email. The message body is user-typed content
     * passed through as-is.
     */
    private async notifyCollabParticipant(params: {
        recipientId: string
        dedupeKey?: string
        eventType: string
        title: { el: string; en: string }
        message: string
        relatedObjectId: string
    }) {
        await sendNotification({
            userId: params.recipientId,
            dedupeKey: params.dedupeKey,
            eventType: params.eventType,
            title: params.title,
            // User-typed content quoted back — there is no translation of a
            // human's own words, so both arms carry the same text.
            message: { el: params.message, en: params.message },
            channels: ["email", "in_app"],
            relatedObjectType: "thread",
            relatedObjectId: params.relatedObjectId,
        })
    }

    async updateActionStatus(userId: string, rolesRaw: string, threadId: string, actionId: string, status: string, dueDate?: Date) {
        const thread = await this.assertThreadAccess(userId, rolesRaw, threadId)
        if (!thread) throw new Error("Forbidden")

        const target = await db.collaborationAction.findFirst({
            where: { id: actionId, threadId },
            select: { id: true },
        })
        if (!target) throw new Error("Action not found")

        const updated = await db.collaborationAction.update({
            where: { id: target.id },
            data: {
                status,
                completedAt: status === "done" ? new Date() : null,
                ...(dueDate ? { dueDate } : {}),
            },
        })

        const openActions = await db.collaborationAction.count({
            where: {
                threadId,
                status: { in: ["pending", "in_progress"] },
            },
        })

        await db.collaborationThread.update({
            where: { id: threadId },
            data: {
                status: openActions === 0 && thread.status === "open" ? "resolved" : thread.status,
                resolvedAt: openActions === 0 ? new Date() : null,
                lastActivityAt: new Date(),
            },
        })

        if (status === "done" || status === "cancelled" || dueDate) {
            await db.notificationEvent.updateMany({
                where: { eventType: "collaboration_action_overdue", relatedObjectId: actionId, status: "sent", channel: "in_app" },
                data: { status: "expired" },
            })
        }
        return updated
    }

    async updateThreadStatus(userId: string, rolesRaw: string, threadId: string, status: string) {
        const thread = await this.assertThreadAccess(userId, rolesRaw, threadId)
        if (!thread) throw new Error("Forbidden")

        return db.collaborationThread.update({
            where: { id: threadId },
            data: {
                status,
                resolvedAt: status === "resolved" || status === "closed" ? new Date() : null,
                lastActivityAt: new Date(),
            },
        })
    }

    async ensureAutomationThread(userId: string, input: {
        relationshipId: string
        policyId?: string | null
        subject: string
        category: "coverage_gap" | "document_request" | "renewal" | "questionnaire" | "general"
        linkedGapInstanceId?: string | null
        linkedQuestionnaireInstanceId?: string | null
        linkedOpportunityId?: string | null
        priority?: "low" | "medium" | "high"
        initialMessage?: string
    }, scope?: ThreadTransaction) {
        const client = scope?.tx ?? db
        const existing = await client.collaborationThread.findFirst({
            where: {
                relationshipId: input.relationshipId,
                category: input.category,
                // Reuse is per POLICY: a question about one policy must not land
                // in an open thread about another.
                ...(input.policyId ? { policyId: input.policyId } : {}),
                ...(input.linkedGapInstanceId ? { linkedGapInstanceId: input.linkedGapInstanceId } : {}),
                ...(input.linkedQuestionnaireInstanceId ? { linkedQuestionnaireInstanceId: input.linkedQuestionnaireInstanceId } : {}),
                status: { in: [...OPEN_THREAD_STATUSES] },
            },
            orderBy: { lastActivityAt: "desc" },
        })

        if (existing) return existing

        // Automation threads are an enhancement riding on a primary action
        // (questionnaire sent, policy shared, gap flagged) — the acceptance
        // gate in createThread must not fail that primary action mid-flow.
        // No thread simply means no follow-up channel yet.
        let thread
        try {
            thread = await this.createThread(userId, "agent,policyholder", {
                relationshipId: input.relationshipId,
                policyId: input.policyId || null,
                subject: input.subject,
                category: input.category,
                priority: input.priority || "medium",
                linkedGapInstanceId: input.linkedGapInstanceId || null,
                // Write the request with its thread. A retry must never find an
                // empty thread after a separate initial-message write failed.
                initialEvent: input.initialMessage,
                linkedQuestionnaireInstanceId: input.linkedQuestionnaireInstanceId || null,
                linkedOpportunityId: input.linkedOpportunityId || null,
            }, scope)
        } catch (error) {
            if (error instanceof Error && error.message === "Relationship not accepted yet") {
                return null
            }
            throw error
        }

        return thread
    }
}

export const collaborationService = new CollaborationService()
