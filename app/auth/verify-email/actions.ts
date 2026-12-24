"use server"

import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { createAdminClient, lookupSupabaseAuthUserByEmail } from "@/lib/supabase/admin"
import { generatePasswordResetToken } from "@/lib/tokens"
import { rowIsClaimed } from "@/lib/auth/account-claim"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { applyEmailChange } from "@/lib/auth/email-change"
import { getTranslations } from "@/lib/i18n"

// Bilingual: these errors are shown VERBATIM on the verify-email page
// (result.error), so on the Greek-default app they must be localised at source —
// lint:i18n-changed only sees .tsx.
const vErr = (language: "el" | "en", el: string, en: string) => (language === "el" ? el : en)

/**
 * A link that was used or has run out. Most of them did their job: the person
 * opened it twice, or a mail scanner opened it first. Only the account's own
 * session learns which it is. Everybody else gets one answer, whatever the
 * address, and a sign-in that comes back here.
 */
async function deadLink(email: string, error: string, language: "el" | "en") {
    const session = await getAuthenticatedUserOrNull()
    if (!session) {
        // No token: it is dead, and this address needs none to be recognised.
        const returnTo = `/auth/verify-email?token=used&email=${encodeURIComponent(email)}${language === "en" ? "&lang=en" : ""}`
        return { success: false as const, error, deadLink: true as const, signInPath: `/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}${language === "en" ? "&lang=en" : ""}` }
    }
    if (session.dbUser.email !== normalizeEmail(email)) return { success: false as const, error }
    if (session.dbUser.emailVerified) return { success: true as const }
    return { success: false as const, error, deadLink: true as const, canResend: true as const }
}

export async function verifyEmailToken(token: string, email: string, language: "el" | "en" = "el") {
    // A public endpoint (CLAUDE.md): a non-string argument is a clean refusal,
    // never a thrown TypeError (security review 2026-11-25, L2).
    if (language !== "en") language = "el"
    try {
        if (typeof token !== "string" || typeof email !== "string" || token.length > 200 || email.length > 320 || !token || !email) {
            return { success: false, error: vErr(language, "Λείπει ο κωδικός ή το email", "Missing token or email") }
        }
        const invalidLink = { success: false as const, error: vErr(language, "Μη έγκυρος ή ληγμένος σύνδεσμος επαλήθευσης", "Invalid or expired verification link") }

        // Sign-up links are stored under the bare address; reset codes and links
        // share the table under `<kind>:<address>` (lib/tokens.ts). The caller
        // names the identifier, so without this line a stranger could try every
        // six-digit reset code here, uncounted, and take the account over.
        if (email.includes(":")) return invalidLink

        // 1. Verify token exists in our database and is valid
        const verificationToken = await db.verificationToken.findFirst({
            where: {
                token,
                identifier: email
            }
        })

        if (!verificationToken) return deadLink(email, invalidLink.error, language)

        if (new Date() > verificationToken.expires) {
            // Clean up expired token
            await db.verificationToken.delete({
                where: {
                    identifier_token: {
                        identifier: verificationToken.identifier,
                        token
                    }
                }
            }).catch(() => { }) // Ignore delete errors
            return deadLink(email, vErr(language, "Ο σύνδεσμος επαλήθευσης έληξε. Ζητήστε νέο σύνδεσμο.", "Verification link has expired. Please request a new one."), language)
        }

        // 2. Update local database (Primary Source of Truth for App)
        const dbUser = await db.user.findUnique({
            where: { email: normalizeEmail(verificationToken.identifier) }
        })

        // The same answer as a bad link: a different one says the token was right.
        if (!dbUser) return deadLink(email, invalidLink.error, language)

        // A claimed account whose address was never proven: the link proves the
        // INBOX, not whoever holds the account. Someone who registered the
        // address first (autoconfirm needs no inbox) would otherwise be
        // certified by the real owner's click — or a mail scanner's page load —
        // and could then accept the owner's advisor (review of #422, M-3).
        // So the stamp lands only for a session that already IS this account.
        // Anyone else signs in and comes back, or sets a new password, which
        // replaces the identity and ends every other session
        // (lib/auth/password-reset.ts). The token is left for that return trip.
        if (rowIsClaimed(dbUser) && !dbUser.emailVerified) {
            const session = await getAuthenticatedUserOrNull()
            if (session?.dbUser.id !== dbUser.id) {
                const returnTo = `/auth/verify-email?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}${language === "en" ? "&lang=en" : ""}`
                const resetToken = await generatePasswordResetToken(dbUser.email)
                return {
                    success: true,
                    needsSession: true as const,
                    signInPath: `/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}`,
                    setPasswordPath: `/auth/reset-password?token=${resetToken.token}&email=${encodeURIComponent(dbUser.email)}${language === "en" ? "&lang=en" : ""}`,
                }
            }
        }

        await db.user.update({
            where: { id: dbUser.id },
            data: { emailVerified: new Date() }
        })

        // 3. An UNCLAIMED row (lib/auth/account-claim.ts) is completed by the
        // person who owns the inbox: the link they just followed is the proof,
        // and the account is finished with a password THEY choose and the terms
        // THEY accept, through a reset token minted for this address. That holds
        // whether or not an auth identity already exists — one minted outside the
        // app is replaced there, not confirmed here (security review 2026-11-25, C1).
        let setPasswordPath: string | undefined
        if (!rowIsClaimed(dbUser)) {
            const resetToken = await generatePasswordResetToken(dbUser.email)
            setPasswordPath = `/auth/reset-password?token=${resetToken.token}&email=${encodeURIComponent(dbUser.email)}&claim=1${language === "en" ? "&lang=en" : ""}`
        } else {
            // A claimed account: mirror the confirmation onto its identity (best
            // effort) — found through the PAGINATED lookup. The bare listUsers()
            // this replaced read one page, so past ~50 accounts the confirmation
            // silently never reached Supabase (A11).
            try {
                const lookup = await lookupSupabaseAuthUserByEmail(verificationToken.identifier)
                if (lookup.status === "found") {
                    await createAdminClient().auth.admin.updateUserById(lookup.user.id, { email_confirm: true })
                } else if (lookup.status === "unavailable") {
                    console.warn("Supabase auth lookup unavailable. Skipping Supabase email confirmation.")
                }
            } catch (adminError) {
                console.warn("Non-critical: Failed to update Supabase verification status:", adminError)
            }
        }

        // 4. Delete the used token
        await db.verificationToken.delete({
            where: {
                identifier_token: {
                    identifier: verificationToken.identifier,
                    token
                }
            }
        }).catch(() => { })

        return setPasswordPath ? { success: true, setPasswordPath } : { success: true }
    } catch (error) {
        console.error("Email verification error:", error)
        return { success: false, error: vErr(language, "Παρουσιάστηκε μη αναμενόμενο σφάλμα κατά την επαλήθευση", "An unexpected error occurred during verification") }
    }
}

/**
 * The link mailed to a new sign-in address. It proves the inbox; the SESSION
 * says whose address changes. Without one, or from another account, nothing is
 * written, so opening somebody else's request does nothing for them.
 */
export async function confirmEmailChange(token: string, email: string, language: "el" | "en" = "el") {
    if (language !== "en") language = "el"
    const copy = getTranslations(language).auth.emailChange
    if (typeof token !== "string" || typeof email !== "string" || token.length > 200 || email.length > 320 || !token || !email) {
        return { success: false as const, error: copy.invalidLink }
    }
    try {
        const session = await getAuthenticatedUserOrNull()
        if (!session) {
            const returnTo = `/auth/verify-email?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}&change=1${language === "en" ? "&lang=en" : ""}`
            return { success: true as const, needsSession: true as const, signInPath: `/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}` }
        }
        const { id, email: current, stripeCustomerId, emailVerified } = session.dbUser
        const result = await applyEmailChange({
            supabaseUserId: session.supabaseUser.id,
            account: { id, email: current, stripeCustomerId, emailVerified },
            newEmail: normalizeEmail(email),
            token,
            language,
        })
        if (result.success) return { success: true as const }
        return { success: false as const, error: { INVALID_LINK: copy.invalidLink, EMAIL_IN_USE: copy.inUse, FAILED: copy.failed }[result.code] }
    } catch (error) {
        console.error("Email change confirmation failed:", error instanceof Error ? error.name : "unknown")
        return { success: false as const, error: copy.failed }
    }
}
