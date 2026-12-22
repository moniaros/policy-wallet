/**
 * An auth identity with no account behind it: somebody registered the address
 * at Supabase directly (the anon key is public, "Confirm email" is off), or a
 * social sign-in was refused before its row existed. It opens nothing in the
 * app, but it kept the address: the signup form told its owner «account
 * exists», and «forgot password» had no account to write to.
 *
 * Not a "use server" module: nothing here is an endpoint.
 */

import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { createAdminClient, lookupSupabaseAuthUserByEmail } from "@/lib/supabase/admin"

/** A signup in flight has an identity a moment before it has a row (a double tap on the button). */
const SIGNUP_IN_FLIGHT_MS = 2 * 60 * 1000

/** Free `email` for a new signup. True only when an identity with no account was removed. */
export async function removeOrphanIdentity(address: string): Promise<boolean> {
    const email = normalizeEmail(address)
    const lookup = await lookupSupabaseAuthUserByEmail(email)
    if (lookup.status !== "found") return false
    const createdAt = Date.parse(lookup.user.created_at ?? "")
    if (!Number.isFinite(createdAt) || Date.now() - createdAt < SIGNUP_IN_FLIGHT_MS) return false
    if (await db.user.findUnique({ where: { email }, select: { id: true } })) return false
    const { error } = await createAdminClient().auth.admin.deleteUser(lookup.user.id)
    if (error) console.error("[orphan-identity] could not be removed", { code: error.code, status: error.status })
    return !error
}
