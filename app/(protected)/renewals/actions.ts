"use server"

import { currencyOf, premiumTotals, type PremiumTotals } from "@/lib/agent/premium-totals"
import { getAgentPolicyVisibilityWhere } from "@/lib/agent-visibility"
import { isPolicyCoverageActive, startOfAthensMonth } from "@/lib/policy-status"
import { renewalStakes, type RenewalStake } from "@/lib/risk/renewal-stakes"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { hasRecordedPremium } from "@/lib/wallet/premium-footprint"
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"
import { db } from "@/lib/db"
import { addressAsName, isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"
import { formatDate } from "@/lib/i18n/format"
import { athensDate } from "@/lib/wellness/nudges"
import { notifyCounterparty } from "@/lib/notifications"
import { calendarDaysUntil, startOfAthensDay } from "@/lib/policy-status"

const RENEWAL_OUTCOMES = ["renewed_same_insurer", "renewed_different_insurer", "lapsed", "cancelled"]

export type RenewalView = {
    id: string
    policyId: string
    policyNumber: string
    insurerName: string
    lineOfBusiness: string
    premiumAmount: number | null
    premiumCurrency: string | null
    customerName: string
    customerId: string
    customerPhone: string | null
    /** Null for a client added without an address. */
    customerEmail: string | null
    policyEndDate: string
    daysBeforeExpiry: number
    status: string
    outcome: string | null
    outcomeNotes: string | null
    outcomeAt: string | null
    lastReminderAt: string | null
    createdAt: string
    /** MEDIC §H renewal-actionable gate: real-date window + owner + an ACTIVE
     *  (customer-accepted) relationship as the servicing-contact basis; known
     *  false positives (completed/renewed) suppressed. */
    readiness: { ready: boolean; missing: string[] }
    /** What the policy states it covers, for a renewal that is still open. */
    stakes?: RenewalStake[]
}

export async function getAgentRenewals(filters?: {
    status?: string
    timeframe?: "7" | "15" | "30" | "60" | "90" | "all"
}): Promise<RenewalView[]> {
    const { dbUser } = await getAuthenticatedUser()
    const policy = await visibleRenewalPolicies(dbUser)

    const statusFilter = filters?.status && filters.status !== "all"
        ? { status: filters.status }
        : {}

    const now = new Date()
    let dateFilter = {}
    if (filters?.timeframe && filters.timeframe !== "all") {
        const days = parseInt(filters.timeframe)
        // Anchor at midday to stay on the intended Athens date across both DST changes.
        const today = startOfAthensDay(now)
        const followingDay = startOfAthensDay(new Date(today.getTime() + (days + 1.5) * 86_400_000))
        const cutoff = new Date(followingDay.getTime() - 1)
        // From the start of today in Athens, not from this instant: end dates are
        // stored at midnight, so `gte: now` hid a policy expiring TODAY from the
        // "next 30 days" view three hours into the day it still covered.
        dateFilter = { policyEndDate: { gte: startOfAthensDay(now), lte: cutoff } }
    }

    const renewals = await db.policyRenewal.findMany({
        where: {
            agentUserId: dbUser.id, policy,
            ...statusFilter,
            ...dateFilter,
        },
        include: {
            policy: {
                select: {
                    id: true,
                    policyNumber: true,
                    insurerName: true,
                    lineOfBusiness: true,
                    premiumAmount: true, premiumCurrency: true,
                    owner: {
                        select: { id: true, name: true, email: true, phoneNumber: true },
                    },
                },
            },
        },
        orderBy: { policyEndDate: "asc" },
    })

    // Contact basis for the readiness gate: an ACTIVE relationship with the
    // policy owner (customer-accepted — servicing contact, not marketing).
    const ownerIds = [...new Set(renewals.map((r) => r.policy.owner.id))]
    const activeRels = ownerIds.length
        ? await db.customerRelationship.findMany({
              where: { agentUserId: dbUser.id, policyholderUserId: { in: ownerIds }, status: 'active' },
              select: { policyholderUserId: true },
          })
        : []
    const activeRelOwners = new Set(activeRels.map((rel) => rel.policyholderUserId))
    // What each open renewal would leave uncovered. The documents are read only
    // for the clients who have one, and only the policies this advisor may see.
    const open = renewals.filter((r) => r.status === "pending" || r.status === "overdue")
    const held = open.length
        ? await db.policy.findMany({
              where: { ...await getAgentPolicyVisibilityWhere(dbUser.id), ownerUserId: { in: [...new Set(open.map((r) => r.policy.owner.id))] }, status: { not: "deleted" } },
              select: { id: true, ownerUserId: true, lineOfBusiness: true, status: true, startDate: true, endDate: true, acordData: true },
          })
        : []
    const stakesOf = (policyId: string, ownerId: string) => {
        const policy = held.find((p) => p.id === policyId)
        return policy && renewalStakes(policy, held.filter((p) => p.ownerUserId === ownerId && p.id !== policyId && isPolicyCoverageActive(p, now)))
    }
    const { gateRenewalActionable } = await import('@/lib/medic/gates')

    return renewals.map((r) => ({
        id: r.id,
        policyId: r.policy.id,
        policyNumber: r.policy.policyNumber,
        insurerName: r.policy.insurerName,
        lineOfBusiness: r.policy.lineOfBusiness,
        premiumCurrency: currencyOf(r.policy),
        premiumAmount: hasRecordedPremium(r.policy) ? Number(r.policy.premiumAmount) : null,
        customerName: r.policy.owner.name || addressAsName(r.policy.owner.email),
        customerId: r.policy.owner.id,
        customerPhone: r.policy.owner.phoneNumber,
        customerEmail: isSyntheticNoEmailAddress(r.policy.owner.email) ? null : r.policy.owner.email,
        policyEndDate: r.policyEndDate.toISOString(),
        // Recomputed, not the stored snapshot. `daysBeforeExpiry` is only written
        // when the renewal cron last touched this row — so a missed cron run (they
        // fail silently) left the agent reading a stale countdown, and this page
        // disagreed with /insights and the wallet about the same policy.
        daysBeforeExpiry: calendarDaysUntil(r.policyEndDate, now),
        status: r.status,
        outcome: r.outcome,
        outcomeNotes: r.outcomeNotes,
        outcomeAt: r.outcomeAt?.toISOString() ?? null,
        lastReminderAt: r.lastReminderAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        stakes: r.status === "pending" || r.status === "overdue" ? stakesOf(r.policy.id, r.policy.owner.id) : undefined,
        readiness: (() => {
            const days = calendarDaysUntil(r.policyEndDate, now)
            const gate = gateRenewalActionable({
                // Actionable window: inside 90 days (overdue counts — an
                // expired-but-unresolved renewal is MORE urgent, not done).
                expiresInWindow: days <= 90,
                // The query is agent-scoped, so an owner always exists.
                ownerAssigned: true,
                consentToContact: activeRelOwners.has(r.policy.owner.id),
                knownFalsePositive:
                    r.status === 'completed' || Boolean(r.outcome?.startsWith('renewed')),
            })
            // "Ready" means the good-enough bar is fully met — the warn-mode
            // allowed flag is about proceeding anyway, not readiness.
            return { ready: gate.missing.length === 0, missing: gate.missing }
        })(),
    }))
}

export async function updateRenewalOutcome(
    renewalId: string,
    data: {
        outcome: "renewed_same_insurer" | "renewed_different_insurer" | "lapsed" | "cancelled"
        notes?: string
    }
): Promise<{ success: boolean; error?: string }> {
    const { dbUser } = await getAuthenticatedUser()
    const policy = await visibleRenewalPolicies(dbUser)

    const renewal = await db.policyRenewal.findFirst({
        where: { id: renewalId, agentUserId: dbUser.id, policy },
        include: {
            policy: { select: { id: true, ownerUserId: true, policyNumber: true, insurerName: true } },
        },
    })

    if (!renewal) {
        return { success: false, error: "NOT_FOUND" }
    }

    // The outcome is told to the customer, so a repeated or stale submit must not
    // tell them twice, and only the four outcomes the form offers are recorded.
    if (!RENEWAL_OUTCOMES.includes(data.outcome)) return { success: false, error: "VALIDATION_ERROR" }
    const notes = typeof data.notes === "string" ? data.notes.trim().slice(0, 2000) : ""

    const isRenewed = data.outcome === "renewed_same_insurer" || data.outcome === "renewed_different_insurer"

    const recorded = await db.policyRenewal.updateMany({
        where: { id: renewalId, status: { in: ["pending", "overdue"] } },
        data: {
            status: isRenewed ? "completed" : data.outcome,
            outcome: data.outcome,
            outcomeNotes: notes || null,
            outcomeAt: new Date(),
        },
    })
    if (recorded.count === 0) return { success: false, error: "ALREADY_RECORDED" }

    // Close the agent's own renewal task. The cron never wrote `taskId`, so the
    // task it opened stayed pending after the outcome was recorded; it names the
    // policy in its link, which is how the cron itself finds it again.
    await db.userTask.updateMany({
        where: {
            userId: dbUser.id,
            type: "renewal",
            status: "pending",
            OR: [
                ...(renewal.taskId ? [{ id: renewal.taskId }] : []),
                { actionUrl: { contains: renewal.policyId } },
            ],
        },
        data: { status: "completed", completedAt: new Date() },
    })

    // Break the silent handoff: tell the customer where their renewal landed.
    // Skip when the agent is also the owner (self-managed policy) to avoid a
    // self-notification.
    // Only someone who accepted this advisor hears from them, as with reminders.
    const accepted = await db.customerRelationship.findFirst({
        where: { agentUserId: dbUser.id, policyholderUserId: renewal.policy.ownerUserId, status: "active" },
        select: { id: true },
    })
    if (accepted && renewal.policy.ownerUserId !== dbUser.id) {
        const outcomeMessage: Record<typeof data.outcome, { el: string; en: string }> = {
            renewed_same_insurer: {
                el: "Το ασφαλιστήριό σας ανανεώθηκε στην ίδια ασφαλιστική.",
                en: "Your policy was renewed with the same insurer.",
            },
            renewed_different_insurer: {
                el: "Το ασφαλιστήριό σας ανανεώθηκε σε νέα ασφαλιστική.",
                en: "Your policy was renewed with a new insurer.",
            },
            lapsed: {
                el: "Το ασφαλιστήριό σας έληξε χωρίς ανανέωση.",
                en: "Your policy lapsed without renewal.",
            },
            cancelled: {
                el: "Το ασφαλιστήριό σας ακυρώθηκε.",
                en: "Your policy was cancelled.",
            },
        }
        await notifyCounterparty({
            userId: renewal.policy.ownerUserId,
            eventType: "renewal_outcome",
            title: {
                el: `Ενημέρωση ανανέωσης: ${renewal.policy.policyNumber}`,
                en: `Renewal update: ${renewal.policy.policyNumber}`,
            },
            message: outcomeMessage[data.outcome],
            relatedObjectType: "policy",
            relatedObjectId: renewal.policy.id,
        })
    }

    return { success: true }
}

export async function getRenewalStats(): Promise<{
    total: number
    pending: number
    overdue: number
    completedThisMonth: number
    lapsedThisMonth: number
    expiringThisWeek: number
    expiringThisMonth: number
    premiumAtRisk: PremiumTotals
}> {
    const { dbUser } = await getAuthenticatedUser()
    const policy = await visibleRenewalPolicies(dbUser)
    const now = new Date()
    const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    const monthFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    const monthStart = startOfAthensMonth(now)

    const [total, pending, overdue, completedThisMonth, lapsedThisMonth, expiringThisWeek, expiringThisMonth, atRiskPolicies] = await Promise.all([
        db.policyRenewal.count({ where: { agentUserId: dbUser.id, policy } }),
        db.policyRenewal.count({ where: { agentUserId: dbUser.id, policy, status: "pending" } }),
        db.policyRenewal.count({ where: { agentUserId: dbUser.id, policy, status: "overdue" } }),
        db.policyRenewal.count({
            where: {
                agentUserId: dbUser.id, policy,
                status: "completed",
                outcomeAt: { gte: monthStart },
            },
        }),
        db.policyRenewal.count({
            where: {
                agentUserId: dbUser.id, policy,
                outcome: "lapsed",
                outcomeAt: { gte: monthStart },
            },
        }),
        db.policyRenewal.count({
            where: {
                agentUserId: dbUser.id, policy,
                status: "pending",
                policyEndDate: { gte: startOfAthensDay(now), lte: weekFromNow },
            },
        }),
        db.policyRenewal.count({
            where: {
                agentUserId: dbUser.id, policy,
                status: "pending",
                policyEndDate: { gte: startOfAthensDay(now), lte: monthFromNow },
            },
        }),
        db.policyRenewal.findMany({
            where: {
                agentUserId: dbUser.id, policy,
                status: { in: ["pending", "overdue"] },
            },
            include: {
                policy: { select: { premiumAmount: true, premiumCurrency: true } },
            },
        }),
    ])

    const premiumAtRisk = premiumTotals(atRiskPolicies.map(r => r.policy))

    return {
        total,
        pending,
        overdue,
        completedThisMonth,
        lapsedThisMonth,
        expiringThisWeek,
        expiringThisMonth,
        premiumAtRisk,
    }
}

export async function sendBatchRenewalReminder(renewalIds: string[]): Promise<{
    success: boolean
    sent: number
    /** Chosen renewals nothing was sent for: already reminded today, no accepted connection, or closed since. */
    skipped?: number
    error?: string
}> {
    const { dbUser } = await getAuthenticatedUser()
    const policy = await visibleRenewalPolicies(dbUser, true)
    // Sending renewal reminders from the renewals list is the "renewal automation"
    // feature (Agent Pro and Agency). This is the only send action; Agent Free and
    // Starter can read the expiring list but not send from it.
    const { canAgentUseFeature } = await import("@/lib/subscription-entitlements")
    if (!(await canAgentUseFeature(dbUser.id, "renewalAutomation"))) {
        return { success: false, sent: 0, error: "PLAN_REQUIRED" }
    }
    const { sendNotification } = await import("@/lib/notifications")
    const chosen = [...new Set(Array.isArray(renewalIds) ? renewalIds : [])].filter((id) => typeof id === "string").slice(0, 500)

    let sent = 0
    // Each renewal once per call, and once per day per customer: the list comes
    // from the caller, and a repeated id was a repeated email.
    const renewals = await db.policyRenewal.findMany({
        where: { id: { in: chosen }, agentUserId: dbUser.id, policy, status: { in: ["pending", "overdue"] } },
        include: {
            policy: {
                select: {
                    id: true,
                    policyNumber: true,
                    insurerName: true,
                    owner: { select: { id: true, preferredLanguage: true } },
                },
            },
        },
    })
    for (const renewal of renewals) {
        const isEl = renewal.policy.owner.preferredLanguage === "el"
        // Athens-zone, like the automated policy_expiring reminder in
        // renewal.service.ts (and the wallet). A bare toLocaleDateString renders
        // in the runtime zone — UTC on Vercel — so a policy ending at Athens
        // midnight was reminded as the PREVIOUS day, disagreeing with both the
        // wallet and the automated reminder for the very same policy.
        //
        // The date is the CYCLE's own (`policyEndDate`, keyed on the resolved end
        // since PW-BRIDGE-01 C-02) — the date the adviser sees on the row they
        // clicked — never the raw `Policy.endDate` column, which names the old
        // period for a renewed policy.
        const title = {
            el: `Υπενθύμιση ανανέωσης: ${renewal.policy.insurerName}`,
            en: `Renewal reminder: ${renewal.policy.insurerName}`,
        }
        const message = {
            el: `Το ασφαλιστήριο ${renewal.policy.policyNumber} λήγει στις ${formatDate(renewal.policyEndDate, "el")}. Ο ασφαλιστικός σας σύμβουλος θα ήθελε να συζητήσετε τις επιλογές ανανέωσης.`,
            en: `Your policy ${renewal.policy.policyNumber} expires on ${formatDate(renewal.policyEndDate, "en")}. Your insurance advisor would like to discuss renewal options.`,
        }

        const outcome = await sendNotification({
            userId: renewal.policy.owner.id,
            eventType: "policy_expiring",
            title,
            message,
            channels: ["email"],
            relatedObjectType: "policy",
            relatedObjectId: renewal.policy.id,
            dedupeKey: `renewal-reminder:${renewal.id}:${athensDate()}`,
        })
        if (outcome?.deduped) continue
        sent++
        // So the row can say when the client last heard about this renewal.
        await db.policyRenewal.update({ where: { id: renewal.id }, data: { lastReminderAt: new Date() } })
    }

    return { success: true, sent, skipped: chosen.length - sent }
}
