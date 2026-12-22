/**
 * "Is this really the account's owner?" for a change an open tab must not be
 * enough for: the password, and the sign-in address (which leads to it).
 *
 * Runs on a throwaway client: signing in on the request-scoped SSR client would
 * write a second set of session cookies as a side effect of the check.
 *
 * Not a "use server" module: nothing here is an endpoint.
 */

import { createClient } from "@supabase/supabase-js"
import { rateLimit } from "@/lib/rate-limit"

export type PasswordCheck = "ok" | "WRONG_PASSWORD" | "RATE_LIMITED"

export async function verifyCurrentPassword(account: { id: string; email: string }, password: string): Promise<PasswordCheck> {
    // Password guessing against a known-good email is the whole attack here.
    // One budget for every form that asks, or each form adds its own guesses.
    const limit = await rateLimit(`account:password-change:${account.id}`, 5, 15 * 60 * 1000)
    if (!limit.success) return "RATE_LIMITED"
    const verifier = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
    })
    const { error } = await verifier.auth.signInWithPassword({ email: account.email, password })
    return error ? "WRONG_PASSWORD" : "ok"
}
