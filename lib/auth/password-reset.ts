/**
 * Setting a password once the inbox is PROVEN — the one implementation behind
 * every reset path (the emailed link: app/auth/actions.ts resetPasswordWithToken;
 * the emailed code: app/api/auth/reset-password). Two copies drifted before:
 * the code path only updated the password on whatever identity held the
 * address, so a squatter who registered it first kept their sessions after the
 * real owner took the account back (security review 2026-11-25, H1).
 *
 * Not a "use server" module: nothing here is an endpoint. Callers validate
 * their token or code FIRST, and decide what to do with an unclaimed row
 * (lib/auth/account-claim.ts) — completing one needs the person's own terms.
 */

import { alertPasswordChanged } from "@/lib/auth/password-changed-alert"
import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { createAdminClient, lookupSupabaseAuthUserByEmail } from "@/lib/supabase/admin"

export const RESET_ROW_SELECT = {
    id: true,
    name: true,
    roles: true,
    emailVerified: true,
    aiProcessingConsentVersion: true,
    termsVersionAccepted: true,
} as const

export type ResetRow = {
    id: string
    name: string | null
    roles: string
    emailVerified: Date | null
    aiProcessingConsentVersion: string | null
    termsVersionAccepted: string | null
}

export type ResetFailure = { success: false; code: "AUTH_UNAVAILABLE" | "UPDATE_FAILED" | "PASSWORD_TOO_LONG" }

/**
 * Supabase Auth hashes with bcrypt, which reads at most 72 BYTES. A Greek
 * passphrase of 37+ letters passes a 128-character form limit and is refused by
 * the auth server — and a refusal AFTER the old identity was deleted left a
 * claimed row with no identity at all (review of #422, M-2). Checked before
 * anything is touched.
 */
export const AUTH_PASSWORD_MAX_BYTES = 72
export function passwordFitsAuthProvider(password: string): boolean {
    return Buffer.byteLength(password, "utf8") <= AUTH_PASSWORD_MAX_BYTES
}

/** The identity that holds the address today, if any. */
export async function existingIdentityFor(email: string): Promise<{ status: "found"; id: string } | { status: "absent" } | { status: "unavailable" }> {
    const lookup = await lookupSupabaseAuthUserByEmail(email)
    if (lookup.status === "found") return { status: "found", id: lookup.user.id }
    return lookup.status === "absent" ? { status: "absent" } : { status: "unavailable" }
}

/**
 * Give the row a fresh auth identity with the password the inbox owner chose.
 * An earlier identity is DELETED first — deleting is what revokes its sessions
 * and refresh tokens; changing its password would not.
 */
export async function replaceIdentity(params: {
    row: Pick<ResetRow, "id" | "name" | "roles">
    email: string
    password: string
    language: "el" | "en"
    existingIdentityId: string | null
}): Promise<{ success: true } | ResetFailure> {
    const { row, email, password, language, existingIdentityId } = params
    if (!passwordFitsAuthProvider(password)) return { success: false, code: "PASSWORD_TOO_LONG" }
    // Whoever held the account before the inbox was proven may have enrolled a
    // passkey, and a passkey signs in on its own. It goes with the identity.
    await db.passkeyCredential.deleteMany({ where: { userId: row.id } })
    await db.webAuthnChallenge.deleteMany({ where: { userId: row.id } })
    const admin = createAdminClient()
    if (existingIdentityId) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(existingIdentityId)
        if (deleteError) {
            console.error("[password-reset] earlier identity could not be removed", { code: deleteError.code, status: deleteError.status })
            return { success: false, code: "UPDATE_FAILED" }
        }
    }
    const { error: createError } = await admin.auth.admin.createUser({
        email: normalizeEmail(email),
        password,
        // The emailed token or code is the confirmation.
        email_confirm: true,
        app_metadata: { roles: row.roles },
        user_metadata: { role: getPrimaryRole(row.roles), language, ...(row.name ? { full_name: row.name } : {}) },
    })
    if (createError) {
        console.error("[password-reset] auth user creation failed", { code: createError.code, status: createError.status })
        if (existingIdentityId) {
            // The old identity is gone and no new one exists. A CLAIMED row with
            // no identity is one any direct Supabase signup for the address
            // would own (sessions bind rows by email), so it is unclaimed — fail
            // closed: no session reaches it, and the inbox owner completes it
            // through the claim link, with their own terms (review of #422, M-2).
            await db.user.update({ where: { id: row.id }, data: { termsVersionAccepted: null } }).catch((error) => {
                console.error("[password-reset] could not unclaim the identity-less row", { name: error instanceof Error ? error.name : "unknown" })
            })
        }
        return { success: false, code: "UPDATE_FAILED" }
    }
    return { success: true }
}

/**
 * A CLAIMED row with an identity: set the password. When the address was never
 * proven, the identity is REPLACED instead — whoever registered the address
 * without its inbox loses every session — and the address is now proven.
 */
export async function resetClaimedAccountPassword(params: {
    row: ResetRow
    email: string
    password: string
    language: "el" | "en"
    existingIdentityId: string
}): Promise<{ success: true } | ResetFailure> {
    const { row, email, password, language, existingIdentityId } = params
    if (!passwordFitsAuthProvider(password)) return { success: false, code: "PASSWORD_TOO_LONG" }
    if (!row.emailVerified) {
        const replaced = await replaceIdentity({ row, email, password, language, existingIdentityId })
        if (!replaced.success) return replaced
        await db.user.update({ where: { id: row.id }, data: { emailVerified: new Date() } })
        await alertPasswordChanged(row.id)
        return { success: true }
    }
    const { error } = await createAdminClient().auth.admin.updateUserById(existingIdentityId, { password })
    if (error) {
        // Supabase's message is English and names the auth server's rule; the
        // cause goes to the log, the reader gets the caller's localized line.
        console.error("[password-reset] password update failed", { code: error.code, status: error.status })
        return { success: false, code: "UPDATE_FAILED" }
    }
    await alertPasswordChanged(row.id)
    return { success: true }
}
