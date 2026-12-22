/**
 * Changing the sign-in address: the link to the new inbox, and the change
 * itself once that link is opened from the account that asked.
 *
 * Not a "use server" module: nothing here is an endpoint. The callers are
 * `updateEmail` (account settings) and `confirmEmailChange` (the link's page),
 * and each takes the account from the session.
 */

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { getTranslations } from "@/lib/i18n"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { logger } from "@/lib/logger"
import { NOTIFICATION_EVENTS } from "@/lib/notifications/registry"
import { stripe } from "@/lib/stripe"
import { sendEmail } from "@/lib/email/email-service"
import { emit } from "@/lib/notifications/dispatch"
import { endRelationshipWrites } from "@/lib/relationships/end-relationship"
import { createAdminClient } from "@/lib/supabase/admin"
import { clearEmailChange, consumeEmailChangeToken, emailTokenIdentifiers, generateEmailChangeToken } from "@/lib/tokens"

type Language = "el" | "en"

/** Mail the link that proves the new address. The old one keeps working until it is opened. */
export async function sendEmailChangeLink(userId: string, newEmail: string, language: Language): Promise<boolean> {
    const copy = getTranslations(language).auth.emailChange
    try {
        const { token } = await generateEmailChangeToken(userId, newEmail)
        const url = new URL("/auth/verify-email", process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")
        url.searchParams.set("token", token)
        url.searchParams.set("email", newEmail)
        url.searchParams.set("change", "1")
        if (language === "en") url.searchParams.set("lang", language)
        const link = url.toString()
        const result = await sendEmail({
            to: newEmail,
            subject: copy.emailSubject,
            text: `${copy.emailBody}\n\n${link}\n\n${copy.emailIgnore}`,
            html: `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2>${copy.emailHeading}</h2>
                    <p>${copy.emailBody}</p>
                    <a href="${link.replace(/&/g, "&amp;")}" style="display: inline-block; padding: 12px 24px; background-color: #10b981; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">${copy.emailCta}</a>
                    <p style="color: #64748b; font-size: 12px;">${copy.emailIgnore}</p>
                </div>
            `,
        })
        if (result.success) return true
    } catch (error) {
        logger("error", "email change: link not sent", { userId, error: error instanceof Error ? error.name : "unknown" })
    }
    await clearEmailChange(userId).catch(() => undefined)
    return false
}

/** Supabase would not take the address: the transaction around it rolls back. */
class AddressRefused extends Error {
    constructor(readonly inUse: boolean) {
        super("the auth server refused the address")
    }
}

/** Move the account to the proven address. `token` is spent whatever follows. */
export async function applyEmailChange(params: {
    supabaseUserId: string
    account: { id: string; email: string; stripeCustomerId: string | null; emailVerified: Date | null }
    newEmail: string
    token: string
    language: Language
}): Promise<{ success: true } | { success: false; code: "INVALID_LINK" | "EMAIL_IN_USE" | "FAILED" }> {
    const { supabaseUserId, account, token, language } = params
    const newEmail = normalizeEmail(params.newEmail)
    if (!(await consumeEmailChangeToken(account.id, newEmail, token))) return { success: false, code: "INVALID_LINK" }

    // An account — or a wallet an advisor prepared — already sits on this
    // address. Asked before Supabase, which knows nothing of prepared rows:
    // changing it there first left the caller signed in to neither.
    if (await db.user.findUnique({ where: { email: newEmail }, select: { id: true } })) return { success: false, code: "EMAIL_IN_USE" }

    // The app finds the row FROM the Supabase address, so the two change
    // together. Supabase goes last inside the transaction: whatever the database
    // refuses is refused before the sign-in address moves, and whatever Supabase
    // refuses undoes the rest. Only a failed commit can still separate them.
    const admin = createAdminClient()
    let moved = false
    let voided: { id: string; agentUserId: string }[] = []
    try {
        await db.$transaction(async (tx) => {
            await tx.user.update({ where: { id: account.id }, data: { email: newEmail, emailVerified: new Date() } })
            // Links and codes mailed for either address stop working with the change.
            await tx.verificationToken.deleteMany({ where: { identifier: { in: [account.email, newEmail].flatMap(emailTokenIdentifiers) } } })
            // An advisor's pending request was made to the OLD address. If that
            // was never proven, proving another one must not be the way to accept
            // it (acceptAdvisorRelationship refuses the unproven).
            if (!account.emailVerified) {
                const pending = await tx.customerRelationship.findMany({
                    where: { policyholderUserId: account.id, status: "pending_activation" },
                    select: { id: true, agentUserId: true, policyholderUserId: true, agent: { select: { email: true } } },
                })
                for (const relationship of pending) {
                    await Promise.all(endRelationshipWrites(tx, { ...relationship, customer: { email: account.email } }, account.id, "customer"))
                }
                voided = pending
            }
            const { error } = await admin.auth.admin.updateUserById(supabaseUserId, { email: newEmail, email_confirm: true })
            if (error) throw new AddressRefused(/already|exists|registered/i.test(error.message))
            moved = true
        }, { timeout: 20_000 })
    } catch (error) {
        if (moved) await restoreSignInAddress(supabaseUserId, account)
        const inUse = error instanceof AddressRefused ? error.inUse : (error as { code?: string })?.code === "P2002"
        if (!inUse) {
            logger("error", "email change: nothing was changed", { userId: account.id, error: error instanceof Error ? error.name : "unknown" })
        }
        return { success: false, code: inUse ? "EMAIL_IN_USE" : "FAILED" }
    }

    // The customer did not refuse these advisors, so nobody is told they did.
    await Promise.all(voided.map((relationship) => emit({
        event: "advisor_relationship_ended",
        userId: relationship.agentUserId,
        title: { el: "Το αίτημα σύνδεσης έληξε", en: "Your connection request has expired" },
        message: {
            el: `Το αίτημά σας προς ${account.email} δεν ισχύει πλέον.`,
            en: `Your request to ${account.email} is no longer valid.`,
        },
        dedupeKey: `relationship_ended:${relationship.id}`,
    }).catch(() => logger("warn", "email change: an advisor was not told their request expired", { relationshipId: relationship.id }))))

    // Checkout and receipts use the Stripe customer's own address.
    if (account.stripeCustomerId) {
        await stripe.customers.update(account.stripeCustomerId, { email: newEmail }).catch(() => {
            logger("warn", "email change: Stripe customer not updated", { userId: account.id })
        })
    }
    await db.securityEvent.create({
        data: { userId: account.id, eventType: "email_change", ipAddress: "unknown", userAgent: "account-settings" },
    }).catch(() => logger("warn", "email change: security event not recorded", { userId: account.id }))
    // The one person who can object to a change they did not make reads the old inbox.
    // Sent directly: the notification bus would now write to the new one.
    const { title, message } = NOTIFICATION_EVENTS.email_change.copy!
    await sendEmail({
        to: account.email,
        subject: `${title[language]} - PolicyWallet`,
        text: message[language],
        html: `<p style="font-family: sans-serif;">${message[language]}</p>`,
    }).catch(() => logger("warn", "email change: the old address was not told", { userId: account.id }))

    revalidatePath("/account")
    return { success: true }
}

/** The commit failed after Supabase moved: put the old address back, or nobody reaches this account. */
async function restoreSignInAddress(supabaseUserId: string, account: { id: string; email: string }): Promise<void> {
    const admin = createAdminClient()
    for (let attempt = 0; attempt < 3; attempt++) {
        const { error } = await admin.auth.admin.updateUserById(supabaseUserId, { email: account.email, email_confirm: true })
        if (!error) return
    }
    logger("error", "email change: the sign-in address was NOT restored; this account cannot sign in until it is", { userId: account.id })
}
