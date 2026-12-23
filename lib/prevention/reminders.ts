import { randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import { emit } from '@/lib/notifications/dispatch'
import { preventionHubEnabled } from './flag'
import { athensDate } from '@/lib/wellness/nudges'
import { currentUpload, renewalAlreadyDecided } from './service'
import { actionsForPolicy } from './catalogue'
import { PREVENTION_POLICY_SELECT } from './service'
import { HEALTH_PROGRESS_CONSENT } from './types'

type Choice = {
    userId: string
    policyId: string
    itemKey: string
    sourceVersion: string
    consentVersion: string | null
    plannedFor?: Date | null
    periodKey: string | null
}

// The tracking log can change independently of the reminder, including during quiet hours.
async function stillDue(row: Choice, now: Date) {
    const source = await db.policy.findFirst({
        where: { id: row.policyId, ownerUserId: row.userId, status: { notIn: ['deleted', 'analyzing'] } },
        select: PREVENTION_POLICY_SELECT,
    })
    if (!source) return false
    const policy = await currentUpload(row.userId, source, now)
    if (!policy || policy.historical || policy.upcoming) return false
    const item = [...policy.items, ...actionsForPolicy(policy)].find(i => i.id === row.itemKey)
    if (!item || item.legacyCheckup || item.sourceVersion !== row.sourceVersion) return false
    if (item.origin === 'renewal' && await renewalAlreadyDecided(row.userId, policy.id, policy.expires)) return false
    if (item.healthRelated && row.consentVersion !== HEALTH_PROGRESS_CONSENT) return false
    if (row.periodKey && row.periodKey !== item.period?.key) return false
    const today = athensDate(now)
    if ((item.dueOn && today > item.dueOn) || (row.plannedFor && today > row.plannedFor.toISOString().slice(0, 10))) return false
    const period = item.period ?? item.logPeriod
    if (!period) return true
    if (today < period.start || today >= period.end) return false
    const use = await db.preventionBenefitUse.findUnique({
        where: { userId_itemKey_periodKey: { userId: row.userId, itemKey: item.id, periodKey: period.key } },
        select: { status: true, sourceVersion: true },
    })
    return !use || (use.sourceVersion === item.sourceVersion && use.status !== 'used')
}

export async function currentReminderItem(
    event: { userId: string; relatedObjectId: string | null; dedupeKey: string | null },
    now: Date,
) {
    const match = /^prevention:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(event.dedupeKey ?? '')
    if (!preventionHubEnabled() || !event.relatedObjectId || !match) return null
    const row = await db.preventionProgress.findUnique({
        where: { id: match[1], userId: event.userId },
    })
    if (!row?.remindAt || !row.remindedAt || !['planned', 'later'].includes(row.status)) return null
    // Older queued events used the item key itself as the link.
    if (!event.relatedObjectId.startsWith('return:') && event.relatedObjectId !== row.itemKey) return null
    const date = row.remindAt.toISOString().slice(0, 10)
    if (date > athensDate(now) || event.dedupeKey !== reminderKey(row.id, date)) return null
    return await stillDue(row, now) ? row.itemKey : null
}

export async function mayDeliverReminder(event: Parameters<typeof currentReminderItem>[0], now: Date) {
    return (await currentReminderItem(event, now)) !== null
}

const reminderKey = (id: string, date: string) => `prevention:${id}:${date}`

export async function runPreventionReminders(now = new Date()) {
    const result = { due: 0, reminded: 0, cancelled: 0, failed: 0 }
    if (!preventionHubEnabled()) return result
    const due = await db.preventionProgress.findMany({ where: { remindAt: { lte: new Date(`${athensDate(now)}T00:00:00Z`) }, remindedAt: null, status: { in: ['planned', 'later'] } }, take: 200, orderBy: { remindAt: 'asc' } })
    result.due = due.length
    for (const row of due) {
        try {
            const current = { id: row.id, updatedAt: row.updatedAt, remindAt: row.remindAt, remindedAt: null }
            if (!await stillDue(row, now)) {
                await db.preventionProgress.updateMany({ where: current, data: { remindAt: null } }); result.cancelled++; continue
            }
            // Conditional row lock + transaction serialises overlapping scans and user cancellation.
            await db.$transaction(async tx => {
                const claimed = await tx.preventionProgress.updateMany({ where: current, data: { remindedAt: now } })
                if (!claimed.count) return
                const sent = await emit({ event: 'prevention_reminder', userId: row.userId,
                    title: { el: 'Το μικρό βήμα που επιλέξατε', en: 'The small step you chose' },
                    message: { el: 'Ζητήσατε μια υπενθύμιση. Δείτε την επιλογή σας στην ενότητα Πρόληψη & παροχές.', en: 'You asked for a reminder. Review your choice in Prevention & benefits.' },
                    relatedObjectType: 'prevention', relatedObjectId: 'return:' + randomUUID(),
                    dedupeKey: reminderKey(row.id, row.remindAt!.toISOString().slice(0,10)) })
                if (!sent.written && !sent.deduped) throw new Error('delivery_not_recorded')
                result.reminded++
            }, { timeout: 30000 })
        } catch { result.failed++ }
    }
    return result
}
