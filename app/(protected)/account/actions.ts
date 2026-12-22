"use server"

import { normalizeEmail } from "@/lib/identity/normalize-email"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { createAdminClient } from "@/lib/supabase/admin"
import { resendVerificationEmail } from "@/app/auth/actions"
import { emailTokenIdentifiers } from "@/lib/tokens"
import { rateLimit } from "@/lib/rate-limit"
import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import { stripe } from "@/lib/stripe"
import { createCheckoutSession } from "@/lib/billing"
import { recordConversionEvent } from "@/lib/journey/conversion-events"
import { openCustomerPortal } from "@/lib/billing/customer-portal"
import { NOTIFICATION_PREFERENCE_GROUPS } from "@/lib/notifications/preference-registry"
import { preferenceRowsForStream } from "@/lib/notifications/preference-channels"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"
import { CHECKOUT_UNAVAILABLE_CODE, checkoutUnavailableSentence } from "@/lib/pricing/checkout-unavailable-copy"

/**
 * Start a paid upgrade. ALWAYS goes through Stripe Checkout — the old
 * "no stripePriceId → grant the plan for free" fallback was a revenue bug
 * (existing free-granted subscriptions are grandfathered until their
 * currentPeriodEnd; see docs/STATUS.md).
 */
// Bilingual account-action error. These strings are shown VERBATIM
// (toast.error(result.error) on the upgrade/account pages), so on the Greek-
// default app they must be localised at source — lint:i18n-changed only sees .tsx.
const acctErr = (language: "el" | "en", el: string, en: string) => (language === "el" ? el : en)

export async function upgradeSubscription(
    planId: string,
    billingPeriod: "monthly" | "annual" = "monthly",
    returnTo?: string
) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: acctErr("el", "Μη εξουσιοδοτημένη πρόσβαση", "Unauthorized") }
    const language: "el" | "en" = resolveUserLanguage(authResult.dbUser.preferredLanguage)

    // This deployment cannot take money (lib/pricing/stripe-mode.ts): say so in
    // the pricing card's own words, with a code the page can branch on. Asked
    // FIRST — before the plan lookup — because no plan changes the answer, and
    // the generic «Αποτυχία έναρξης της πληρωμής» it used to fall through to
    // invited a retry that cannot succeed (journeys audit 2026-11-25, A2).
    const checkout = publicCheckoutAvailability()
    if (!checkout.available) {
        return {
            code: CHECKOUT_UNAVAILABLE_CODE,
            error: checkoutUnavailableSentence(checkout.reason, language),
        }
    }

    const plan = await db.plan.findUnique({ where: { id: planId } })
    if (!plan) return { error: acctErr(language, "Το πρόγραμμα δεν βρέθηκε", "Plan not found") }
    if (Number(plan.price) <= 0) return { error: acctErr(language, "Το πρόγραμμα δεν είναι διαθέσιμο για αγορά", "Plan is not purchasable") }
    // Admin-deactivated plans take no new checkouts (createCheckoutSession
    // enforces this too — this is the friendlier server-action error path).
    if (plan.isActive === false) return { error: acctErr(language, "Το πρόγραμμα δεν είναι διαθέσιμο για αγορά", "Plan is not purchasable") }

    // Don't start a redundant checkout for the plan the user is already on
    // (the pricing UI disables that button; this is the server-side backstop).
    const existing = await db.subscription.findFirst({
        where: { userId: authResult.dbUser.id, planId, status: "active" },
    })
    if (existing) return { error: acctErr(language, "Είστε ήδη σε αυτό το πρόγραμμα.", "You are already on this plan.") }

    try {
        const checkout = await createCheckoutSession(
            authResult.dbUser.id,
            planId,
            billingPeriod,
            returnTo
        )
        // Server-action checkouts (upgrade page, account, agent pricing)
        // bypass /api/v1/billing/checkout — mirror the funnel event here too.
        await recordConversionEvent(authResult.dbUser.id, "checkout_started", {
            plan: planId,
            billingPeriod,
            source: "upgrade_action",
        })
        return { url: checkout.url }
    } catch (error) {
        // The door's own refusal (a race with the check above): same sentence.
        if (error instanceof Error && error.message === CHECKOUT_UNAVAILABLE_CODE) {
            return {
                code: CHECKOUT_UNAVAILABLE_CODE,
                error: checkoutUnavailableSentence(publicCheckoutAvailability().reason, language),
            }
        }
        logger('error', 'Stripe checkout creation failed', { error })
        return { error: acctErr(language, "Αποτυχία έναρξης της πληρωμής", "Failed to initialize payment") }
    }
}

export async function createBillingPortalSession() {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    if (!authResult.dbUser.stripeCustomerId) {
        return { error: "No billing information found" }
    }

    try {
        const session = await openCustomerPortal(authResult.dbUser.stripeCustomerId)

        return { url: session.url }
    } catch (error) {
        logger('error', 'Stripe portal creation failed', { error })
        return { error: "Failed to open billing portal" }
    }
}

export async function cancelSubscription(subscriptionId: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: acctErr("el", "Μη εξουσιοδοτημένη πρόσβαση", "Unauthorized") }
    const language: "el" | "en" = resolveUserLanguage(authResult.dbUser.preferredLanguage)

    const failure = { error: acctErr(language, "Αποτυχία ακύρωσης της συνδρομής μέσω Stripe. Δοκιμάστε ξανά ή χρησιμοποιήστε την πύλη χρεώσεων.", "Failed to cancel the subscription with Stripe. Please try again or use the billing portal.") }
    if (typeof subscriptionId !== "string" || !subscriptionId) return failure

    // A customer can hold a professional subscription too. Bind the operation
    // to the exact personal contract they reviewed, including on a stale tab.
    const where = {
        id: subscriptionId, userId: authResult.dbUser.id, status: "active",
        provider: "stripe", plan: { planType: { not: "agent" } },
    }
    const sub = await db.subscription.findFirst({ where, select: { stripeSubscriptionId: true } })
    if (!sub) return failure

    if (sub.stripeSubscriptionId) {
        try {
            const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, {
                cancel_at_period_end: true,
            })
            if (!updated.cancel_at_period_end) return failure
        } catch (error) {
            // A missing subscription can also indicate the wrong account or
            // mode. Only a confirmed cancellation can stop the local renewal.
            logger("error", "Stripe cancel_at_period_end failed", {
                stripeSubscriptionId: sub.stripeSubscriptionId,
                error: error instanceof Error ? error.message : String(error),
            })
            return failure
        }
    }

    const result = await db.subscription.updateMany({
        where: { ...where, stripeSubscriptionId: sub.stripeSubscriptionId },
        data: { autoRenew: false },
    })
    if (!result.count) return failure
    revalidatePath("/account/plan")
    revalidatePath("/account")
    return { success: true }
}

export async function deleteAccount() {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    const userId = authResult.dbUser.id

    try {
        const existingOpenRequest = await db.deletionRequest.findFirst({
            where: {
                userId,
                status: {
                    in: ["requested", "in_review", "approved", "processing"],
                },
            },
        })

        if (existingOpenRequest) {
            // Machine-readable code — the Settings UI maps it to localized copy.
            return { error: "DELETION_ALREADY_PENDING" }
        }

        const request = await db.deletionRequest.create({
            data: {
                userId,
                status: "requested",
                legalBasis: "GDPR_ARTICLE_17",
            },
        })

        // The subject is both actor and subject here, so targetUserId is the
        // same id — the row still belongs in the right-of-access trail.
        //
        // This used to set `isBreakGlass: true`. It was the only write of that
        // column anywhere, and it was the wrong event for it: a person
        // exercising Art. 17 on their own account is the opposite of an
        // emergency override of someone else's data. The column is gone.
        await (db.activityLog as any).create({
            data: {
                adminUserId: userId,
                adminEmail: "security",
                actionType: "ACCOUNT_DELETION_REQUESTED",
                description: `User account ${userId} requested GDPR deletion. Request id: ${request.id}`,
                targetUserId: userId,
            }
        })

        logger('info', 'Account deletion requested', { userId, requestId: request.id })

        return { success: true, requestId: request.id }
    } catch (error) {
        logger('error', 'Account deletion request failed', { userId, error })
        return { error: "Failed to create deletion request" }
    }
}

/**
 * Self-service withdrawal of a pending deletion request. Only possible while
 * the request has not been approved for execution — after that the erasure
 * may already be in flight and withdrawal goes through support. The row is
 * kept (finalized as rejected with a withdrawal note) so the request history
 * stays accountable.
 */
export async function cancelDeletionRequest() {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    const userId = authResult.dbUser.id

    const openRequest = await db.deletionRequest.findFirst({
        where: {
            userId,
            status: { in: ["requested", "in_review"] },
        },
    })

    if (!openRequest) {
        const inFlight = await db.deletionRequest.findFirst({
            where: { userId, status: { in: ["approved", "processing"] } },
            select: { id: true },
        })
        return { error: inFlight ? "DELETION_IN_FLIGHT" : "NO_OPEN_REQUEST" }
    }

    await db.deletionRequest.update({
        where: { id: openRequest.id },
        data: {
            status: "rejected",
            reviewedAt: new Date(),
            operatorNotes: `${openRequest.operatorNotes ? `${openRequest.operatorNotes}\n` : ""}${new Date().toISOString()} - Withdrawn by the data subject (self-service)`,
        },
    })

    await (db.activityLog as any).create({
        data: {
            adminUserId: userId,
            adminEmail: "security",
            actionType: "ACCOUNT_DELETION_WITHDRAWN",
            description: `User ${userId} withdrew deletion request ${openRequest.id}`,
        }
    })

    revalidatePath("/account")
    return { success: true }
}

export async function updateProfile({ name, phone }: { name?: string; phone?: string }) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    await db.user.update({
        where: { id: authResult.dbUser.id },
        data: {
            ...(name && { name }),
            ...(phone && { phoneNumber: phone })
        }
    })

    revalidatePath("/account")
    return { success: true }
}

export async function updateEmail(newEmail: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    const email = normalizeEmail(String(newEmail || ""))
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "INVALID_EMAIL" }
    if (email === normalizeEmail(authResult.dbUser.email || "")) return { success: true }

    // Each change mails a stranger's address if the caller names one.
    const changes = await rateLimit(`account:email-change:${authResult.dbUser.id}`, 5, 60 * 60 * 1000)
    if (!changes.success) return { error: "EMAIL_UPDATE_FAILED" }

    // An account — or a wallet an advisor prepared — already sits on this
    // address. Asked before Supabase, which knows nothing of prepared rows:
    // changing it there first left the caller signed in to neither.
    const taken = await db.user.findUnique({ where: { email }, select: { id: true } })
    if (taken) return { error: "EMAIL_IN_USE" }

    // The app resolves the DB user FROM the Supabase auth email, so the two must
    // change together: Supabase auth (the source of truth) first, then the row.
    const oldEmail = authResult.dbUser.email
    const admin = createAdminClient()
    const { error } = await admin.auth.admin.updateUserById(authResult.supabaseUser.id, {
        email,
        email_confirm: true,
    })
    if (error) {
        return { error: /already|exists|registered/i.test(error.message) ? "EMAIL_IN_USE" : "EMAIL_UPDATE_FAILED" }
    }

    // Nobody has proven the new inbox yet. Keeping the old proof let anyone put
    // another person's address on a verified account, and receive what that
    // address is sent: calendar invitations, an advisor's documents. Links and
    // codes mailed for either address stop working with the change.
    try {
        await db.$transaction([
            db.user.update({ where: { id: authResult.dbUser.id }, data: { email, emailVerified: null } }),
            db.verificationToken.deleteMany({ where: { identifier: { in: [oldEmail, email].flatMap(emailTokenIdentifiers) } } }),
        ])
    } catch (dbError) {
        logger("error", "email change: the row did not follow; restoring the sign-in address", {
            userId: authResult.dbUser.id,
            error: dbError instanceof Error ? dbError.name : "unknown",
        })
        await admin.auth.admin.updateUserById(authResult.supabaseUser.id, { email: oldEmail, email_confirm: true })
        return { error: "EMAIL_UPDATE_FAILED" }
    }
    // Checkout and receipts use the Stripe customer's own address.
    if (authResult.dbUser.stripeCustomerId) {
        await stripe.customers.update(authResult.dbUser.stripeCustomerId, { email }).catch(() => {
            logger("warn", "email change: Stripe customer not updated", { userId: authResult.dbUser.id })
        })
    }
    await resendVerificationEmail(email, resolveUserLanguage(authResult.dbUser.preferredLanguage))

    await db.securityEvent.create({
        data: {
            userId: authResult.dbUser.id,
            eventType: 'email_change',
            ipAddress: 'unknown',
            userAgent: 'account-settings',
        }
    })

    revalidatePath("/account")
    return { success: true }
}


/**
 * Switch one notification stream on or off — across EVERY channel that
 * reaches the customer outside the app.
 *
 * The export this replaced (`toggleNotificationPreference`) took
 * `(eventType, channel, enabled)` and the settings screen called it with
 * `channel: "email"` hardcoded: a switch labelled as the stream governed one
 * pipe of it, so "off" silenced email while push — an implemented transport,
 * VAPID-keyed in production — kept firing, and the customer was told nothing.
 * The channel dimension is decided here, derived from the channel registry
 * (`PREFERENCE_CHANNELS`); a client cannot name a channel, and only streams
 * the preference registry declares are writable. `in_app` is deliberately
 * not governed — see lib/notifications/preference-channels.ts.
 *
 * One transaction: the switch governs the whole stream, and a half-applied
 * write is exactly the split state the group exists to prevent.
 */
export async function setNotificationStreamPreference(eventType: string, enabled: boolean) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }

    const group = NOTIFICATION_PREFERENCE_GROUPS.find((g) => g.eventType === eventType)
    // "use server" makes this a public endpoint: refuse anything but the
    // declared streams rather than writing arbitrary rows.
    if (!group) return { error: "Unknown stream" }

    const rows = preferenceRowsForStream(authResult.dbUser.id, group, enabled)
    await db.$transaction(
        rows.map((row) =>
            db.notificationPreference.upsert({
                where: {
                    userId_eventType_channel: {
                        userId: row.userId,
                        eventType: row.eventType,
                        channel: row.channel,
                    },
                },
                update: { enabled: row.enabled },
                create: row,
            })
        )
    )

    revalidatePath("/account/notifications")
    return { success: true }
}
