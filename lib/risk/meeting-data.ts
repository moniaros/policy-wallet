import { db } from "@/lib/db"
import { MEETING_KIND, meetingSchema, type ClientMeeting } from "./decisions"

export interface SavedMeeting extends Omit<ClientMeeting, "kind"> { id: string }
export interface ClientTask { id: string; title: string; due: string | null }

/** This advisor's own records about a client. Call only after `clientForRisk` let the advisor in. */
export async function loadMeetings(agentUserId: string, customerId: string) {
    const [entries, tasks] = await Promise.all([
        db.reviewEntry.findMany({ where: { userId: agentUserId, kind: MEETING_KIND, recipientId: customerId }, select: { id: true, details: true } }),
        db.userTask.findMany({
            // Reviews of a decision are on the agenda already, under the risk itself.
            where: { userId: agentUserId, status: "pending", actionUrl: { contains: `/customers/${customerId}` }, NOT: { id: { startsWith: "risk_" } } },
            select: { id: true, title: true, dueDate: true },
            orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
            take: 10,
        }),
    ])
    const meetings = entries.flatMap(({ id, details }): SavedMeeting[] => {
        const parsed = meetingSchema.safeParse(details)
        if (!parsed.success) return []
        const { kind: _kind, ...meeting } = parsed.data
        return [{ id, ...meeting }]
    }).sort((a, b) => b.date.localeCompare(a.date))
    return { meetings, tasks: tasks.map((t): ClientTask => ({ id: t.id, title: t.title, due: t.dueDate?.toISOString() ?? null })) }
}
