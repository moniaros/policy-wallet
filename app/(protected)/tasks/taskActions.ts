"use server"

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { taskLink } from "@/lib/tasks/task-link"
import { revalidatePath } from "next/cache"

const TASK_TYPES = ["reminder", "request", "recommendation", "general"]

export type CreateTaskData = {
    userId: string
    title: string
    description?: string
    type?: string // 'reminder', 'request', 'recommendation', 'general'
    priority?: string // 'low', 'medium', 'high'
    dueDate?: string
    actionUrl?: string
    actionLabel?: string
}

export async function createUserTask(data: CreateTaskData) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { success: false, error: "Unauthorized" }

    // `data` arrives from the browser and is read by another person.
    const title = typeof data.title === "string" ? data.title.trim() : ""
    if (!title || title.length > 200) return { success: false, error: "Invalid title" }
    if (data.description !== undefined && (typeof data.description !== "string" || data.description.length > 5000)) return { success: false, error: "Invalid description" }
    if (data.type !== undefined && !TASK_TYPES.includes(data.type)) return { success: false, error: "Invalid type" }
    if (data.priority !== undefined && !["low", "medium", "high"].includes(data.priority)) return { success: false, error: "Invalid priority" }
    const dueDate = data.dueDate ? new Date(data.dueDate) : null
    if (dueDate && Number.isNaN(dueDate.getTime())) return { success: false, error: "Invalid date" }

    // A task may only be assigned to yourself or to a customer you have an active
    // relationship with — not to an arbitrary user id. Admins are exempt.
    const isSelf = data.userId === authResult.dbUser.id
    const isAdmin = authResult.dbUser.roles?.includes("admin")
    if (!isSelf && !isAdmin) {
        const relationship = await db.customerRelationship.findFirst({
            where: {
                agentUserId: authResult.dbUser.id,
                policyholderUserId: data.userId,
                // Accepted, as for a conversation, a questionnaire or a document
                // request: an agent creates the relationship by typing an email,
                // so anything less lets them write into any member's task list.
                status: "active",
            },
            select: { id: true },
        })
        if (!relationship) return { success: false, error: "Unauthorized" }
    }
    const actionUrl = data.actionUrl ? taskLink(data.actionUrl, isSelf) : null
    if (actionUrl === "") return { success: false, error: "Invalid link" }

    try {
        const task = await db.userTask.create({
            data: {
                userId: data.userId,
                creatorUserId: authResult.dbUser.id,
                title,
                description: data.description,
                type: data.type || 'general',
                priority: data.priority || 'medium',
                dueDate,
                actionUrl,
                actionLabel: data.actionLabel,
                status: 'pending'
            }
        })

        revalidatePath(`/tasks`)
        revalidatePath(`/recommendations`)
        revalidatePath(`/customers/${data.userId}`)

        return { success: true, taskId: task.id }
    } catch (e) {
        console.error("Failed to create task", e)
        return { success: false, error: "Failed to create task" }
    }
}

/**
 * Create a task assigned to the caller themselves.
 *
 * `createUserTask` requires an explicit `data.userId`, which suits the agent
 * flows that assign work to a named customer. Client components creating their
 * OWN reminders (the `ctaType: 'task'` branch actions) do not reliably know
 * their database user id — it is not the Supabase auth id — and letting the
 * browser supply it would be handing the client a field the server is about to
 * authorize against. Resolving it here removes both problems; the existing
 * authorization logic in `createUserTask` is left exactly as it was and still
 * runs (this path simply always satisfies its `isSelf` branch).
 */
export async function createSelfTask(data: Omit<CreateTaskData, "userId">) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { success: false, error: "Unauthorized" }

    return createUserTask({ ...data, userId: authResult.dbUser.id })
}

export async function updateTaskStatus(taskId: string, status: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { success: false, error: "Unauthorized" }
    if (status !== "pending" && status !== "completed") return { success: false, error: "Invalid status" }

    try {
        // Evaluate permissions? 
        // Ideally check if user owns the task or is the creator/agent. 
        // For now, simple check:
        const task = await db.userTask.findUnique({ where: { id: taskId } })
        if (!task) return { success: false, error: "Task not found" }

        // Allow if user is recipient OR creator
        if (task.userId !== authResult.dbUser.id && task.creatorUserId !== authResult.dbUser.id) {
            return { success: false, error: "Unauthorized" }
        }

        await db.userTask.update({
            where: { id: taskId },
            data: {
                status,
                completedAt: status === 'completed' ? new Date() : null
            }
        })

        revalidatePath(`/tasks`)
        revalidatePath(`/recommendations`)
        revalidatePath(`/dashboard`)
        revalidatePath(`/dashboard/agent`)
        return { success: true }
    } catch (e) {
        console.error("Failed to update task", e)
        return { success: false, error: "Failed to update task" }
    }
}
