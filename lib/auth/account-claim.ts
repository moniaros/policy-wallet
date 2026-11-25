/**
 * Who may take over an existing `User` row (journeys audit 2026-11-25, A1).
 *
 * An advisor who adds a customer by email creates a password-less row and can
 * attach policies to it (lib/services/customer.service.ts createCustomer,
 * addPolicyForCustomer). Until Nov 2026 `registerUser` adopted that row for
 * whoever signed up first with the address — rewrote its name, roles and
 * language and signed the visitor in — with nothing proving the visitor owned
 * the inbox. Supabase "Confirm email" is off in production and the app's own
 * verification gate defaults off, so the visitor landed in a wallet holding
 * someone else's insurance documents.
 *
 * A row is now adopted only on PROOF that the person holds the address:
 *   - an invite that was emailed to that very address (`inviteProvesAddress`),
 *   - an OAuth identity whose provider confirmed the address, or a magic link
 *     (app/auth/callback/route.ts), or
 *   - the verification link this module's callers send, followed by choosing a
 *     password through the emailed reset token (app/auth/verify-email/actions.ts
 *     → app/auth/actions.ts resetPasswordWithToken).
 * Anything else creates no auth user, no session and no write over the row.
 */

import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { hasPasswordCredential, isActivatedAccount } from "@/lib/services/credential-signals"

/**
 * True only for a live, unconsumed invite that was sent to `email`. The token
 * travelled through that inbox, so presenting it is proof of the address — a
 * token for a DIFFERENT address proves nothing about this one.
 */
export async function inviteProvesAddress(token: string | null | undefined, email: string): Promise<boolean> {
    const trimmed = token?.trim()
    const address = normalizeEmail(email)
    if (!trimmed || !address) return false
    const invite = await db.invite.findUnique({
        where: { token: trimmed },
        select: { inviteeEmail: true, consumedAt: true, expiresAt: true },
    })
    if (!invite || invite.consumedAt || invite.expiresAt < new Date()) return false
    return normalizeEmail(invite.inviteeEmail) === address
}

/** Has a person ever used this row as their own account (vs an advisor-created placeholder)? */
export async function rowIsActivatedAccount(user: {
    id: string
    emailVerified: Date | null
    lastActiveAt: Date | null
}): Promise<boolean> {
    return isActivatedAccount({
        hasPassword: await hasPasswordCredential(db, user.id),
        emailVerified: user.emailVerified,
        lastActiveAt: user.lastActiveAt,
    })
}
