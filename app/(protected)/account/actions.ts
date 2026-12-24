"use server"

import { extractSubscriptionPeriod } from "@/lib/billing/subscription-period"
import { notifyRenewalStopped } from "@/lib/billing/subscription-notices"
import { z } from "zod"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { updateUserProfileSchema } from "@/lib/validations/user"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { createAdminClient } from "@/lib/supabase/admin"
import { verifyCurrentPassword } from "@/lib/auth/verify-current-password"
import { sendEmailChangeLink } from "@/lib/auth/email-change"
import { clearEmailChange } from "@/lib/tokens"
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
import { checkoutAvailabilityFor, publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"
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
    const checkout = checkoutAvailabilityFor(authResult.dbUser)
    if (!checkout.available) {
        return {
            code: CHECKOUT_UNAVAILABLE_CODE,
            error: checkoutUnavailableSentence(checkout.reason, language),
        }
    }

    const plan = await db.plan.findUnique({ where: { id: planId } })
    if (!plan) return { error: acctErr(language, "Το πλάνο δεν βρέθηκε", "Plan not found") }
    if (Number(plan.price) <= 0) return { error: acctErr(language, "Το πλάνο δεν είναι διαθέσιμο για αγορά", "Plan is not purchasable") }
    // Admin-deactivated plans take no new checkouts (createCheckoutSession
    // enforces this too — this is the friendlier server-action error path).
    if (plan.isActive === false) return { error: acctErr(language, "Το πλάνο δεν είναι διαθέσιμο για αγορά", "Plan is not purchasable") }

    // Don't start a redundant checkout for the plan the user is already on
    // (the pricing UI disables that button; this is the server-side backstop).
    const existing = await db.subscription.findFirst({
        where: { userId: authResult.dbUser.id, planId, status: "active" },
    })
    if (existing) return { error: acctErr(language, "Είστε ήδη σε αυτό το πλάνο.", "You are already on this plan.") }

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
        // An active plan was turned away above, so this one is waiting for a payment.
        if (error instanceof Error && error.message === "SUBSCRIPTION_EXISTS") {
            return { error: acctErr(language, "Έχετε ήδη αυτό το πλάνο, αλλά η τελευταία πληρωμή δεν ολοκληρώθηκε. Ενημερώστε την κάρτα σας στη σελίδα της συνδρομής σας.", "You already have this plan, but the last payment did not go through. Update your card on your subscription page.") }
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
        const session = await openCustomerPortal(
            authResult.dbUser.stripeCustomerId,
            resolveUserLanguage(authResult.dbUser.preferredLanguage),
        )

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

    // A customer can hold a wallet plan and a professional one. The id binds the
    // operation to the exact contract they reviewed, including on a stale tab.
    const where = {
        id: subscriptionId, userId: authResult.dbUser.id, status: "active",
        provider: "stripe",
    }
    const sub = await db.subscription.findFirst({
        where,
        select: { stripeSubscriptionId: true, autoRenew: true, currentPeriodEnd: true, plan: { select: { displayName: true } } },
    })
    if (!sub) return failure
    let accessUntil = sub.currentPeriodEnd

    if (sub.stripeSubscriptionId) {
        try {
            const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, {
                cancel_at_period_end: true,
            })
            if (!updated.cancel_at_period_end) return failure
            accessUntil = extractSubscriptionPeriod(updated).end ?? accessUntil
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

    // Whoever turns the switch writes to the customer: this action, or the
    // webhook if Stripe's own event got here first. Never both.
    const turnedOff = await db.subscription.updateMany({
        where: { ...where, stripeSubscriptionId: sub.stripeSubscriptionId, autoRenew: true },
        data: { autoRenew: false },
    })
    if (!turnedOff.count) {
        const alreadyOff = await db.subscription.findFirst({ where: { ...where, autoRenew: false }, select: { id: true } })
        if (!alreadyOff) return failure
    } else if (sub.stripeSubscriptionId) {
        await notifyRenewalStopped(authResult.dbUser.id, sub.stripeSubscriptionId, sub.plan.displayName, accessUntil, new Date())
    }
    revalidatePath("/account/plan")
    revalidatePath("/account")
    return { success: true }
}

/**
 * Undo «stop renewal» while the paid period is still running. It continues the
 * contract the customer already has, so it needs no checkout, and it works
 * while new purchases are closed.
 */
export async function resumeSubscription(subscriptionId: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: acctErr("el", "Μη εξουσιοδοτημένη πρόσβαση", "Unauthorized") }
    const language: "el" | "en" = resolveUserLanguage(authResult.dbUser.preferredLanguage)
    const failure = { error: acctErr(language, "Η ανανέωση δεν ενεργοποιήθηκε. Δοκιμάστε ξανά ή χρησιμοποιήστε την πύλη χρεώσεων.", "Renewal was not turned on. Please try again or use the billing portal.") }
    if (typeof subscriptionId !== "string" || !subscriptionId) return failure

    const where = {
        id: subscriptionId, userId: authResult.dbUser.id, status: "active",
        provider: "stripe", currentPeriodEnd: { gt: new Date() },
    }
    const sub = await db.subscription.findFirst({ where, select: { stripeSubscriptionId: true } })
    if (!sub?.stripeSubscriptionId) return failure

    try {
        const current = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId)
        if (current.status !== "active" && current.status !== "trialing") return failure
        if (!extractSubscriptionPeriod(current).renews) {
            // Stripe takes one of the two at a time: the flag, or a fixed end date.
            const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId,
                current.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: "" })
            if (!extractSubscriptionPeriod(updated).renews) return failure
        }
    } catch (error) {
        logger("error", "Stripe renewal could not be resumed", {
            stripeSubscriptionId: sub.stripeSubscriptionId,
            error: error instanceof Error ? error.message : String(error),
        })
        return failure
    }

    const result = await db.subscription.updateMany({
        where: { ...where, stripeSubscriptionId: sub.stripeSubscriptionId },
        data: { autoRenew: true },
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

const ProfileFields = z.object({
    name: updateUserProfileSchema.shape.name,
    phone: z.string().trim().max(32).optional(),
})

export async function updateProfile(fields: { name?: string; phone?: string }) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }
    const parsed = ProfileFields.safeParse(fields)
    if (!parsed.success) return { error: "VALIDATION_ERROR" }
    const { name, phone } = parsed.data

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

/**
 * Ask to change the sign-in address. Nothing moves until the link mailed to the
 * NEW address is opened from this account (confirmEmailChange): moving first
 * left whoever mistyped an address locked out of their own wallet, and put
 * other people's addresses on accounts that had never seen their inbox.
 *
 * It asks for the password, as changing the password does: whoever holds the
 * sign-in address can reset the password, so an open tab must not be enough to
 * move it. An account that has only ever used Google or LinkedIn sets one first
 * through «Ξεχάσατε τον κωδικό» — it will need it, because that provider
 * vouches for the old address.
 */
export async function updateEmail(newEmail: string, currentPassword: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return { error: "Unauthorized" }
    const { dbUser } = authResult

    const email = normalizeEmail(String(newEmail || ""))
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "INVALID_EMAIL" }
    if (email === normalizeEmail(dbUser.email || "")) {
        await clearEmailChange(dbUser.id)
        return { success: true }
    }

    if (typeof currentPassword !== "string" || !currentPassword) return { error: "WRONG_PASSWORD" }
    const check = await verifyCurrentPassword({ id: dbUser.id, email: dbUser.email }, currentPassword)
    if (check !== "ok") return { error: check }

    // Each request mails an address the caller names.
    const [byAccount, byAddress] = await Promise.all([
        rateLimit(`account:email-change:${dbUser.id}`, 5, 60 * 60 * 1000),
        rateLimit(`account:email-change-mail:${email}`, 3, 15 * 60 * 1000),
    ])
    if (!byAccount.success || !byAddress.success) return { error: "EMAIL_UPDATE_FAILED" }

    // The answer signup gives for ANY address with a row. A different one for a
    // wallet an advisor prepared would tell whoever types an address, by
    // comparing the two, that an advisor holds this person as a client.
    if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { error: "EMAIL_IN_USE" }

    if (!(await sendEmailChangeLink(dbUser.id, email, resolveUserLanguage(dbUser.preferredLanguage)))) {
        return { error: "EMAIL_UPDATE_FAILED" }
    }
    revalidatePath("/account")
    return { success: true, pendingEmail: email }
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
