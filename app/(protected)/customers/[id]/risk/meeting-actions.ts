"use server"

import { createHash } from "crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { MEETING_KIND, entryKey, meetingSchema } from "@/lib/risk/decisions"
import { athensDate } from "@/lib/wellness/nudges"

const id = z.string().min(1).max(128)
const meetingInput = z.object({ customerId: id, meeting: meetingSchema.omit({ kind: true }) })
const taskId = (userId: string, customerId: string) => "meeting_" + createHash("sha256").update(JSON.stringify([userId, customerId])).digest("hex")

/** One record per client and day. The next contact is one task: a later record moves it. */
export async function saveClientMeeting(input: z.input<typeof meetingInput>) {
    const parsed = meetingInput.safeParse(input)
    if (!parsed.success) return { success: false as const }
    const { customerId, meeting } = parsed.data
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || !isAgentRole(auth.dbUser.roles)) return { success: false as const }
    // A record of something that has not happened yet is a plan, not a record.
    if (meeting.date > athensDate()) return { success: false as const }
    const userId = auth.dbUser.id
    const relationship = await db.customerRelationship.findFirst({
        where: { ...liveAgentRelationshipsWhere(userId), policyholderUserId: customerId },
        select: { id: true, lastInteractionAt: true },
    })
    if (!relationship) return { success: false as const }
    const key = entryKey(`meeting:${meeting.date}`, customerId, userId)
    const details = { ...meeting, kind: MEETING_KIND }
    const copy = advisorRiskCopy[resolveUserLanguage(auth.dbUser.preferredLanguage)].meeting
    const task = taskId(userId, customerId)
    const page = `/customers/${customerId}/risk?view=meeting`
    const held = new Date(meeting.date)
    // The task follows the latest record: an older one filled in later leaves it alone.
    const later = await db.reviewEntry.findFirst({ where: { userId, kind: MEETING_KIND, recipientId: customerId, key: { gt: key } }, select: { id: true } })
    await db.$transaction([
        db.reviewEntry.upsert({
            where: { userId_kind_key: { userId, kind: MEETING_KIND, key } },
            create: { userId, recipientId: customerId, kind: MEETING_KIND, key, details },
            update: { details },
        }),
        // No client name in the task: it opens a page that checks who may read it.
        ...(later ? [] : [meeting.next
            ? db.userTask.upsert({
                where: { id: task },
                create: { id: task, userId, creatorUserId: userId, type: "reminder", title: copy.task, actionLabel: copy.taskOpen, actionUrl: page, dueDate: new Date(meeting.next) },
                update: { dueDate: new Date(meeting.next), status: "pending", completedAt: null },
            })
            : db.userTask.deleteMany({ where: { id: task, userId } })]),
        ...(!relationship.lastInteractionAt || relationship.lastInteractionAt < held
            ? [db.customerRelationship.update({ where: { id: relationship.id }, data: { lastInteractionAt: held } })] : []),
    ])
    revalidatePath(`/customers/${customerId}/risk`)
    revalidatePath("/tasks")
    return { success: true as const }
}

export async function removeClientMeeting(input: { customerId: string; entryId: string }) {
    const parsed = z.object({ customerId: id, entryId: id }).safeParse(input)
    if (!parsed.success) return { success: false as const }
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false as const }
    const { customerId, entryId } = parsed.data
    const mine = { userId: auth.dbUser.id, kind: MEETING_KIND, recipientId: customerId }
    const entry = await db.reviewEntry.findFirst({ where: { ...mine, id: entryId }, select: { id: true, key: true } })
    if (!entry) return { success: false as const }
    const later = await db.reviewEntry.findFirst({ where: { ...mine, key: { gt: entry.key } }, select: { id: true } })
    await db.$transaction([
        db.reviewEntry.deleteMany({ where: { ...mine, id: entry.id } }),
        ...(later ? [] : [db.userTask.deleteMany({ where: { id: taskId(mine.userId, customerId), userId: mine.userId } })]),
    ])
    revalidatePath(`/customers/${customerId}/risk`)
    revalidatePath("/tasks")
    return { success: true as const }
}
