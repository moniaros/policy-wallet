import { db } from "@/lib/db"
import { currentCheckupPolicy } from "@/lib/services/checkup-reminder.service"
import { currentReminderItem } from "./reminders"

// The reference identifies a delivery, never its recipient or an entitlement.
// Only an authenticated owner with a still-current choice can resolve it.
export async function reminderReturn(userId: string, token: string | string[], now: Date) {
    if (typeof token !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token)) return null
    const event = await db.notificationEvent.findFirst({
        where: { userId, relatedObjectType: 'prevention', relatedObjectId: 'return:' + token, status: 'sent' },
        select: { userId: true, eventType: true, relatedObjectId: true, dedupeKey: true },
    })
    if (!event) return null
    if (event.eventType === 'benefit_reminder') {
        const policyId = await currentCheckupPolicy(event, now)
        return policyId ? { kind: 'annual' as const, policyId } : null
    }
    if (event.eventType !== 'prevention_reminder') return null
    const itemId = await currentReminderItem(event, now)
    return itemId ? { kind: 'step' as const, itemId } : null
}
