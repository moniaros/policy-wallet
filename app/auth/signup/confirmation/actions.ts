"use server"

import { emailVerificationRequired, getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { localInboxUrl } from "@/lib/email/local-inbox"
import { isSyntheticPhoneEmail } from "@/lib/auth/phone-auth"

export async function getSignupCheckpointState() {
    const authUser = await getAuthenticatedUserOrNull()

    if (!authUser) {
        return {
            authenticated: false,
            required: true,
            email: "",
            verified: false,
            needsEmailVerification: false,
        }
    }

    const email = authUser.dbUser.email || authUser.supabaseUser.email || ""
    const isSynthetic = email ? isSyntheticPhoneEmail(email) : false
    // Our own record only. Supabase "Confirm email" is OFF in production, so
    // `supabaseUser.email_confirmed_at` is stamped at signup for every account
    // and proves nothing — reading it here meant the «Επαλήθευση email» card
    // never appeared and nothing ever asked a new person to verify (journeys
    // audit A1). `dbUser.emailVerified` is written only by the link we send.
    const verified = Boolean(authUser.dbUser.emailVerified || isSynthetic)

    return {
        authenticated: true,
        localInbox: localInboxUrl(),
        required: await emailVerificationRequired(authUser.dbUser),
        email,
        verified,
        needsEmailVerification: Boolean(email) && !isSynthetic && !verified,
    }
}
