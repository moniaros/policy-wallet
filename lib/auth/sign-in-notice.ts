/**
 * What a sign-in changed that the person did not ask for: a password that no
 * longer works, or an account that kept its own role. Set by /auth/callback,
 * shown by `SignInNotice` until it is dismissed.
 *
 * A cookie, not a query parameter: the first sign-in goes on to onboarding, and
 * a redirect drops the parameter before anybody has read the message. Wording
 * only, never an authorization signal.
 */
export const SIGN_IN_NOTICE_COOKIE = "pw_sign_in_notice"
export const SIGN_IN_NOTICE_MAX_AGE_SECONDS = 10 * 60

export type SignInNoticeKind = "access_reset" | "role_mismatch"

export function parseSignInNotice(value: string | undefined): SignInNoticeKind | null {
    return value === "access_reset" || value === "role_mismatch" ? value : null
}
