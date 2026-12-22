/**
 * Perk Reminder Service
 *
 * Scans active policies for perks/benefits with reminderRecommended=true
 * and sends periodic in-app notifications to ensure users don't miss
 * free services, prevention programs, and assistance features.
 *
 * Run as a daily cron job via /api/v1/jobs/perk-reminders
 */

import { startOfAthensDay, expiryWindowWhere, resolvePolicyLifecycle } from "@/lib/policy-status"
import { db } from "@/lib/db"
import { sendNotification } from "@/lib/notifications"
import { logger } from "@/lib/logger"
import type { AcordData } from "@/lib/schemas/acord-data"
import { NOTIFICATION_EVENTS } from "@/lib/notifications/registry"

/**
 * Find all active policies with at least one perk that has
 * reminderRecommended=true, skip those already reminded about within 90 days,
 * and send ONE notification per policy.
 *
 * The notification is generic on purpose. It reaches a lock screen and an email
 * preview, and it used to carry the insurer, the policy number, the perk's text
 * and its phone — on a health policy, health information. The policy it links
 * to names the perks. One per policy, because five perks were five emails.
 */
export async function runPerkReminderScan(): Promise<{
    scanned: number
    remindersGenerated: number
    errors: number
}> {
    let scanned = 0
    let remindersGenerated = 0
    let errors = 0

    try {
        // Get all active policies with ACORD data
        const activePolicies = await db.policy.findMany({
            where: {
                status: { in: ["active", "pending_review"] },
                // A policy in force until tonight still has its perks. Admitted on
                // the resolved column (raw column only while it is NULL) and
                // re-checked below through the one lifecycle call (C-01b).
                ...expiryWindowWhere(startOfAthensDay(new Date())),
                acordData: { not: undefined },
            },
            select: {
                id: true,
                status: true,
                startDate: true,
                endDate: true,
                acordData: true,
                ownerUserId: true,
            },
        })

        scanned = activePolicies.length

        const policiesToRemind: { userId: string; policyId: string }[] = []

        for (const policy of activePolicies) {
            if (!policy.acordData || !policy.ownerUserId) continue
            // Cover that the lifecycle says has ENDED has no perks to remind about,
            // whatever the coarse window admitted (a renewed period is resolved here).
            const { status, daysUntilExpiry: daysLeft } = resolvePolicyLifecycle(policy)
            if (status === "upcoming") continue
            if (daysLeft !== null && daysLeft < 0) continue

            const perks = (policy.acordData as unknown as AcordData).perksAndBenefits
            if (!Array.isArray(perks) || !perks.some((perk) => perk.reminderRecommended)) continue
            policiesToRemind.push({ userId: policy.ownerUserId, policyId: policy.id })
        }

        const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
        const recentReminders = await db.notificationEvent.findMany({
            where: {
                eventType: "perk_reminder",
                createdAt: { gt: ninetyDaysAgo },
                userId: { in: [...new Set(policiesToRemind.map((p) => p.userId))] },
            },
            select: { userId: true, relatedObjectId: true },
        })
        const alreadyReminded = new Set(recentReminders.map((r) => `${r.userId}:${r.relatedObjectId}`))
        const copy = NOTIFICATION_EVENTS.perk_reminder.copy!

        for (const { userId, policyId } of policiesToRemind) {
            if (alreadyReminded.has(`${userId}:${policyId}`)) continue
            try {
                await sendNotification({
                    userId,
                    eventType: "perk_reminder",
                    title: copy.title,
                    message: copy.message,
                    relatedObjectType: "policy",
                    relatedObjectId: policyId,
                })
                remindersGenerated++
            } catch (err) {
                errors++
                logger("error", "Failed to send perk reminder", {
                    userId,
                    policyId,
                    error: err instanceof Error ? err.message : String(err),
                })
            }
        }
    } catch (err) {
        logger("error", "Perk reminder scan failed", {
            error: err instanceof Error ? err.message : String(err),
        })
        errors++
    }

    return { scanned, remindersGenerated, errors }
}
