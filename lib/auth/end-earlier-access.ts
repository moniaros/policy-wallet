/**
 * End every way into an account that predates the proof of its inbox.
 *
 * Supabase's "Confirm email" is off, so anybody can register an address first
 * and hold a password, a session or a passkey on it. When the inbox owner then
 * arrives — by emailed link, or through a provider that vouches for the address
 * — they land on the SAME identity, and marking the address proven would have
 * certified the earlier holder along with them. The password reset replaces the
 * identity (lib/auth/password-reset.ts); this is the same step for a sign-in
 * that carries no new password, and it keeps the session that proved the inbox.
 *
 * `supabase` is that session's own client: the auth server ends every other
 * session when a password changes from inside one.
 *
 * Returns false when the earlier access may still stand. The caller must then
 * neither mark the address proven nor let the session through.
 */

import { randomBytes } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { db } from "@/lib/db"
import { PASSKEY_CLAIM, syncPasskeyClaim } from "@/lib/auth/passkeys"

/** `userId` is null when the address has no account row yet: the identity alone can predate it. */
export async function endEarlierAccess(supabase: Pick<SupabaseClient, "auth">, userId: string | null): Promise<boolean> {
    try {
        // A password nobody knows. The suffix satisfies any character-class rule.
        const { data, error } = await supabase.auth.updateUser({ password: `${randomBytes(24).toString("base64url")}aA1!` })
        if (error || !data.user) {
            console.error("[end-earlier-access] password not replaced", { code: error?.code, status: error?.status })
            return false
        }
        const { error: othersError } = await supabase.auth.signOut({ scope: "others" })
        if (othersError) {
            console.error("[end-earlier-access] other sessions not ended", { code: othersError.code, status: othersError.status })
            return false
        }
        if (!userId) return true
        // A passkey signs in on its own.
        await db.passkeyCredential.deleteMany({ where: { userId } })
        await db.webAuthnChallenge.deleteMany({ where: { userId } })
        // The proxy asks for a second factor while the identity still counts
        // one, and nobody could answer it.
        if (Number(data.user.app_metadata?.[PASSKEY_CLAIM] ?? 0) > 0) await syncPasskeyClaim(userId, data.user.id)
        return true
    } catch (error) {
        console.error("[end-earlier-access] failed", { name: error instanceof Error ? error.name : "unknown" })
        return false
    }
}
