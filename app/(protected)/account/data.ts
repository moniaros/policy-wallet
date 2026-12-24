import { latestContract } from "@/lib/billing/latest-contract"
import { pendingEmailChange } from "@/lib/tokens"
import "server-only"

import type { WithdrawalDetails } from "@/lib/billing/withdrawal-copy"
import { subscriptionRate, type SubscriptionRate } from "@/lib/billing/subscription-rate"
import { db } from "@/lib/db"
import { listPasskeys, passkeysEnabled, type PasskeySummary } from "@/lib/auth/passkeys"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { resolveAgentEntitlements, resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { cookies } from "next/headers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveActiveRole } from "@/lib/auth/role-routing"
import { liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { storedPolicyCount } from "@/lib/policy-quota"
import { canRunDeepAnalysis } from "@/lib/monetization/feature-gates"
import { getCanonicalPlanForTier, getPlanById } from "@/lib/pricing/plan-catalog"
import { syncRevenueCatSubscription } from "@/lib/services/revenuecat.service"
import { startOfAthensMonth } from "@/lib/policy-status"
import { NOTIFICATION_PREFERENCE_GROUPS } from "@/lib/notifications/preference-registry"
import { streamReachesOut } from "@/lib/notifications/preference-channels"
import type { AgentTier, EntitlementLimits, PlanTier } from "@/types/subscription-entitlements"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

/**
 * Per-section loaders.
 *
 * Settings used to run one `getAccountData()` for all three tabs on every
 * visit: the whole subscription graph, 50 referrals and 50 credit transactions
 * for a tab that is not rendered, payment methods and invoices that are never
 * written, and a RevenueCat sync — all to show someone their own name. Each
 * loader here fetches what its own route renders and nothing else.
 */

// ── Profile ──────────────────────────────────────────────────────────

export interface ProfileData {
    name: string | null
    email: string
    /** A new address waiting for its link to be opened. */
    pendingEmail: string | null
    phone: string | null
    language: "el" | "en"
    roles: string
    createdAt: string
}

export async function getProfileData(): Promise<ProfileData> {
    const { dbUser } = await getAuthenticatedUser()
    return {
        name: dbUser.name,
        email: dbUser.email ?? "",
        pendingEmail: await pendingEmailChange(dbUser.id),
        phone: dbUser.phoneNumber,
        language: resolveUserLanguage(dbUser.preferredLanguage),
        roles: dbUser.roles,
        createdAt: dbUser.createdAt.toISOString(),
    }
}

// ── Plan & billing ───────────────────────────────────────────────────

export interface PlanSubscription {
    id: string
    status: string
    currentPeriodEnd: string
    autoRenew: boolean
    /** "revenue_cat" means the store owns the subscription, not us. */
    provider: string | null
    rate: SubscriptionRate | null
    /** Bought here, so a stopped renewal can be turned back on here. */
    resumable: boolean
}

type SubscriptionRow = Pick<PlanSubscription, "id" | "status" | "autoRenew" | "provider"> & {
    currentPeriodEnd: Date
    stripeSubscriptionId: string | null
}

function toPlanSubscription(row: SubscriptionRow, rate: SubscriptionRate | null): PlanSubscription {
    return {
        id: row.id,
        status: row.status,
        currentPeriodEnd: rate?.trial?.endsAt ?? row.currentPeriodEnd.toISOString(),
        autoRenew: rate?.trial?.renewing ?? row.autoRenew,
        provider: row.provider,
        rate,
        resumable: row.provider === "stripe" && Boolean(row.stripeSubscriptionId),
    }
}

export interface PlanData {
    tier: PlanTier
    isPaid: boolean
    limits: EntitlementLimits
    plan: {
        id: string
        displayName: string
        monthlyEur: number
        annualEur: number
    } | null
    subscription: PlanSubscription | null
    /** The plan whose last charge failed: its features are paused until the card is updated. */
    paymentFailedPlan: string | null
    /** The plan they had until it ended, while they are back on the free one. */
    previousPlan: string | null
    /** Whether the payment provider has a customer record — no record, no portal. */
    hasBillingAccount: boolean
    withdrawal: WithdrawalDetails | null
    usage: {
        /** The binding limit on the organiser tiers. */
        policiesStored: number
        policiesLimit: number | null
        analysesThisMonth: number
        /** null = unlimited. 0 = the tier includes none. */
        analysesLimit: number | null
        /** Whether this tier has an AI allowance worth metering at all. */
        hasAiBudget: boolean
    }
    /** The next tier up, when there is one to sell. */
    upgradeTarget: { id: string; displayName: string; monthlyEur: number; annualEur: number; billing: "monthly" | "annual" } | null
}

const NEXT_TIER: Partial<Record<PlanTier, PlanTier>> = { free: "plus", plus: "pro" }

export async function getPlanData(): Promise<PlanData> {
    const { dbUser } = await getAuthenticatedUser()

    // Mobile subscriptions are owned by the store; this is the one place that
    // needs them reconciled, so the sync lives here rather than on every
    // settings page load.
    await syncRevenueCatSubscription(dbUser.id)

    const [entitlements, subscription, policiesStored, analysesThisMonth, contracts, pastDue, latest] = await Promise.all([
            resolveUserEntitlements(dbUser.id),
            db.subscription.findFirst({
                where: { userId: dbUser.id, status: "active", plan: { planType: { not: "agent" } } },
                include: { plan: true },
                orderBy: { createdAt: "desc" },
            }),
            // The count the quota gate applies (A12), so the meter and the gate agree.
            storedPolicyCount(dbUser.id, db),
            db.activityLog.count({
                where: {
                    adminUserId: dbUser.id,
                    actionType: "POLICY_ANALYZED",
                    // The reader's month, not the server's — see startOfAthensMonth.
                    timestamp: { gte: startOfAthensMonth(new Date()) },
                },
            }),
        // A customer can still submit a declaration after stopping renewal.
        // Show their web contracts even if a newer subscription replaced one.
        db.subscription.findMany({
            where: { userId: dbUser.id, provider: "stripe", stripeSubscriptionId: { not: null }, plan: { planType: "policyholder" } },
            orderBy: { createdAt: "desc" },
            select: { id: true, createdAt: true, plan: { select: { displayName: true } } },
        }),
        db.subscription.findFirst({
            where: { userId: dbUser.id, status: "past_due", plan: { planType: { not: "agent" } } },
            orderBy: { createdAt: "desc" },
            select: { plan: { select: { displayName: true } } },
        }),
        latestContract(dbUser.id, "policyholder"),
    ])
    const previous = !entitlements.isPaid && latest?.status === "expired" ? latest : null

    const catalogPlan = subscription?.planId
        ? await getPlanById(subscription.planId)
        : await getCanonicalPlanForTier(entitlements.tier)

    // The plan and period picked at sign-up are the ones offered here too, as on
    // Home. Someone who has been a customer since is offered what they had.
    const chosen = previous
        ? { selectedPlan: previous.planId, selectedBilling: previous.billing }
        : entitlements.isPaid ? null : await db.policyholderProfile.findUnique({
        where: { userId: dbUser.id }, select: { preferences: true },
    }).then((row) => row?.preferences as { selectedPlan?: unknown; selectedBilling?: unknown } | null)
    const choseFamily = chosen?.selectedPlan === "ph-pro"
    const nextTierKey = choseFamily ? "pro" : NEXT_TIER[entitlements.tier]
    const preferred = nextTierKey ? await getCanonicalPlanForTier(nextTierKey) : null
    // A Free user at capacity can use Plus. Only suggest Family instead if Plus isn't offered.
    const nextPlan = !entitlements.isPaid && (!preferred?.isActive || !preferred.isPublic)
        ? await getCanonicalPlanForTier("pro")
        : preferred

    const rate = entitlements.isPaid && subscription?.provider === "stripe"
        ? await subscriptionRate(subscription.stripeSubscriptionId, dbUser.stripeCustomerId)
        : null

    return {
        tier: entitlements.tier,
        isPaid: entitlements.isPaid,
        limits: entitlements.limits,
        plan: catalogPlan
            ? {
                  id: catalogPlan.id,
                  displayName: catalogPlan.displayName,
                  monthlyEur: catalogPlan.monthlyEur,
                  annualEur: catalogPlan.effectiveAnnualEur,
              }
            : null,
        subscription: subscription ? toPlanSubscription(subscription, rate) : null,
        paymentFailedPlan: subscription ? null : (pastDue?.plan.displayName ?? null),
        previousPlan: previous?.planName ?? null,
        hasBillingAccount: Boolean(dbUser.stripeCustomerId),
        withdrawal: contracts.length && dbUser.email ? {
            email: dbUser.email,
            name: dbUser.name ?? "",
            contracts: contracts.map(row => ({ id: row.id, plan: row.plan.displayName, started: row.createdAt.toISOString() })),
        } : null,
        usage: {
            policiesStored,
            policiesLimit: entitlements.limits.policies,
            analysesThisMonth,
            analysesLimit: entitlements.limits.aiAnalysisPerMonth,
            // The processing budget only BINDS where the deep analysis runs
            // (canRunDeepAnalysis, orchestrator) — on Free/Plus the card and its
            // "once it runs out, analyses wait until next month" line described a
            // monthly cap production does not enforce (PREVENTION_PERSONALIZATION_ENABLED=0).
            hasAiBudget:
                canRunDeepAnalysis(entitlements.tier) &&
                (entitlements.limits.monthlyTokenBudget === null || entitlements.limits.monthlyTokenBudget > 0),
        },
        // After a failed charge the way back is the card. Stripe still holds the
        // subscription, so a second purchase of it would only be refused.
        upgradeTarget:
            (subscription || !pastDue) && nextPlan && nextPlan.isActive && nextPlan.isPublic
                ? {
                      id: nextPlan.id,
                      displayName: nextPlan.displayName,
                      monthlyEur: nextPlan.monthlyEur,
                      annualEur: nextPlan.effectiveAnnualEur,
                      // Someone who pays by the year is shown the next plan by the year too.
                      billing: rate?.period === "annual" ||
                          (chosen?.selectedPlan === nextPlan.id && chosen.selectedBilling === "annual") ? "annual" : "monthly",
                  }
                : null,
    }
}

// ── Security ─────────────────────────────────────────────────────────

/**
 * The event types anything in this codebase actually writes. The old settings
 * screen also rendered `logout` and a success/failure flag, and hardcoded a
 * device name and a location for every row — three columns that could only
 * ever print the same constant.
 */
export type SecurityEventType = "login_success" | "email_change" | "password_change"

export interface SecurityData {
    events: Array<{ id: string; type: SecurityEventType | string; ip: string | null; at: string }>
    /**
     * R-01: passkeys, shown only while the deployment enables them — a block
     * that cannot enrol anything is the dead list the screen refuses to show.
     */
    passkeys: { enabled: boolean; items: PasskeySummary[] }
}

export async function getSecurityData(): Promise<SecurityData> {
    const { dbUser } = await getAuthenticatedUser()
    const events = await db.securityEvent.findMany({
        where: { userId: dbUser.id },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { id: true, eventType: true, ipAddress: true, createdAt: true },
    })

    const passkeysOn = passkeysEnabled()
    return {
        passkeys: { enabled: passkeysOn, items: passkeysOn ? await listPasskeys(dbUser.id) : [] },
        events: events.map((e) => ({
            id: e.id,
            type: e.eventType,
            // `unknown` is what the account actions write when they have no
            // request context; showing it as a value would be a lie.
            ip: e.ipAddress && e.ipAddress !== "unknown" ? e.ipAddress : null,
            at: e.createdAt.toISOString(),
        })),
    }
}

// ── Notifications ────────────────────────────────────────────────────

export interface NotificationSettingsData {
    /**
     * Per stream (keyed by the group's primary event type): does it still
     * reach the customer outside the app? Computed here, server-side, by
     * `streamReachesOut` — the client gets a verdict, not raw rows, so the
     * screen never re-derives the channel dimension (and never learns the
     * channel vocabulary; the guard in notification-preference-keys.test.ts
     * holds it to that).
     */
    streams: Record<string, boolean>
    quietHours: { enabled: boolean; start: number; end: number; timezone: string } | null
    /**
     * The §9.5 cadence controls (P1-09b). `outboundPaused` is true only on an
     * explicit stored maxPerDay of 0 — the customer's global off switch. The
     * ceiling lives on the policyholder profile, so `ceilingConfigurable` is
     * false for roles that have none. Null = unreadable; the section hides
     * (same contract as quietHours) rather than rendering controls whose
     * current state it would be guessing.
     */
    cadence: {
        outboundPaused: boolean
        monthlyCeiling: number | null
        ceilingConfigurable: boolean
    } | null
}

async function getCadenceControlsState(dbUser: {
    id: string
    roles: string | null
}): Promise<NotificationSettingsData["cadence"]> {
    try {
        const { parseMonthlyCeiling } = await import("@/lib/notifications/cadence")
        const ceilingConfigurable = (dbUser.roles ?? "")
            .split(",")
            .map((r) => r.trim())
            .includes("policyholder")
        const [settings, profile] = await Promise.all([
            db.userNotificationSettings.findUnique({
                where: { userId: dbUser.id },
                select: { maxPerDay: true },
            }),
            ceilingConfigurable
                ? db.policyholderProfile.findUnique({
                      where: { userId: dbUser.id },
                      select: { preferences: true },
                  })
                : null,
        ])
        const prefs = (profile?.preferences ?? {}) as Record<string, unknown>
        return {
            outboundPaused: settings?.maxPerDay === 0,
            monthlyCeiling: parseMonthlyCeiling(prefs.outboundMonthlyCeiling),
            ceilingConfigurable,
        }
    } catch {
        // Same contract as getQuietHours: a preference read must never take
        // down the page, and controls whose state we would be guessing hide.
        return null
    }
}

export async function getNotificationSettingsData(): Promise<NotificationSettingsData> {
    const { dbUser } = await getAuthenticatedUser()
    const { getQuietHours } = await import("./quiet-hours-actions")

    const [preferences, quietHours, cadence] = await Promise.all([
        db.notificationPreference.findMany({
            where: { userId: dbUser.id },
            select: { eventType: true, channel: true, enabled: true },
        }),
        getQuietHours(),
        getCadenceControlsState(dbUser),
    ])

    const streams: Record<string, boolean> = {}
    for (const group of NOTIFICATION_PREFERENCE_GROUPS) {
        streams[group.eventType] = streamReachesOut(preferences, group)
    }

    return { streams, quietHours: quietHours ?? null, cadence }
}

// ── Privacy & data ───────────────────────────────────────────────────

export interface PrivacyData {
    consents: Array<{ type: string; version: string; acceptedAt: string }>
    aiConsentGiven: boolean
    pendingDeletion: boolean
}

export async function getPrivacyData(): Promise<PrivacyData> {
    const { dbUser } = await getAuthenticatedUser()

    const [rows, openDeletionRequest] = await Promise.all([
        db.consentAudit.findMany({
            where: { userId: dbUser.id },
            orderBy: { acceptedAt: "desc" },
            take: 40,
            select: { consentType: true, policyVersion: true, acceptedAt: true },
        }),
        db.deletionRequest.findFirst({
            where: {
                userId: dbUser.id,
                status: { in: ["requested", "in_review", "approved", "processing"] },
            },
            select: { id: true },
        }),
    ])

    // The audit table is append-only, so a consent given three times has three
    // rows. Only the latest per type is a statement about today.
    const latest = new Map<string, { type: string; version: string; acceptedAt: string }>()
    for (const row of rows) {
        if (latest.has(row.consentType)) continue
        latest.set(row.consentType, {
            type: row.consentType,
            version: row.policyVersion,
            acceptedAt: row.acceptedAt.toISOString(),
        })
    }

    return {
        consents: [...latest.values()],
        aiConsentGiven: Boolean(dbUser.aiProcessingConsentVersion),
        pendingDeletion: Boolean(openDeletionRequest),
    }
}

export interface AgentPlanData {
    tier: AgentTier
    isPaid: boolean
    subscription: PlanSubscription | null
    paymentFailed: boolean
    customers: number
    maxCustomers: number | null
    analysesPerMonth: number | null
    hasBillingAccount: boolean
    /** They also hold, or held, a personal wallet plan: show that section as well. */
    hasPersonalPlan: boolean
}

/** The professional plan, or null for someone not working as an agent right now. */
export async function getAgentPlanData(): Promise<AgentPlanData | null> {
    const { dbUser } = await getAuthenticatedUser()
    const requested = (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value
    if (resolveActiveRole(dbUser.roles, requested) !== "agent") return null

    const [entitlements, subscription, pastDue, customers, personal] = await Promise.all([
        resolveAgentEntitlements(dbUser.id),
        db.subscription.findFirst({
            where: { userId: dbUser.id, status: "active", plan: { planType: "agent" } },
            orderBy: { createdAt: "desc" },
            select: { id: true, status: true, currentPeriodEnd: true, autoRenew: true, provider: true, stripeSubscriptionId: true },
        }),
        db.subscription.findFirst({
            where: { userId: dbUser.id, status: "past_due", plan: { planType: "agent" } },
            select: { id: true },
        }),
        db.customerRelationship.count({ where: liveAgentRelationshipsWhere(dbUser.id) }),
        db.subscription.findFirst({
            where: { userId: dbUser.id, plan: { planType: "policyholder", price: { gt: 0 } } },
            select: { id: true },
        }),
    ])
    const rate = entitlements.isPaid && subscription?.provider === "stripe"
        ? await subscriptionRate(subscription.stripeSubscriptionId, dbUser.stripeCustomerId)
        : null

    return {
        tier: entitlements.tier,
        isPaid: entitlements.isPaid,
        subscription: entitlements.isPaid && subscription ? toPlanSubscription(subscription, rate) : null,
        paymentFailed: !subscription && Boolean(pastDue),
        customers,
        maxCustomers: entitlements.limits.maxCustomers,
        analysesPerMonth: entitlements.limits.aiAnalysesPerMonth,
        hasBillingAccount: Boolean(dbUser.stripeCustomerId),
        hasPersonalPlan: Boolean(personal),
    }
}
