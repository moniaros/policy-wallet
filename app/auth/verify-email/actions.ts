"use server"

import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { createAdminClient, lookupSupabaseAuthUserByEmail } from "@/lib/supabase/admin"
import { generatePasswordResetToken } from "@/lib/tokens"
import { rowIsClaimed } from "@/lib/auth/account-claim"

// Bilingual: these errors are shown VERBATIM on the verify-email page
// (result.error), so on the Greek-default app they must be localised at source —
// lint:i18n-changed only sees .tsx.
const vErr = (language: "el" | "en", el: string, en: string) => (language === "el" ? el : en)

export async function verifyEmailToken(token: string, email: string, language: "el" | "en" = "el") {
    // A public endpoint (CLAUDE.md): a non-string argument is a clean refusal,
    // never a thrown TypeError (security review 2026-11-25, L2).
    if (language !== "en") language = "el"
    try {
        if (typeof token !== "string" || typeof email !== "string" || token.length > 200 || email.length > 320 || !token || !email) {
            return { success: false, error: vErr(language, "Λείπει ο κωδικός ή το email", "Missing token or email") }
        }

        // 1. Verify token exists in our database and is valid
        const verificationToken = await db.verificationToken.findFirst({
            where: {
                token,
                identifier: email
            }
        })

        if (!verificationToken) {
            return { success: false, error: vErr(language, "Μη έγκυρος ή ληγμένος σύνδεσμος επαλήθευσης", "Invalid or expired verification link") }
        }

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
            return { success: false, error: vErr(language, "Ο σύνδεσμος επαλήθευσης έληξε. Ζητήστε νέο σύνδεσμο.", "Verification link has expired. Please request a new one.") }
        }

        // 2. Update local database (Primary Source of Truth for App)
        const dbUser = await db.user.findUnique({
            where: { email: normalizeEmail(verificationToken.identifier) }
        })

        if (!dbUser) {
            return { success: false, error: vErr(language, "Ο χρήστης δεν βρέθηκε", "User not found") }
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
