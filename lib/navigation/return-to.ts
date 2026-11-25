import { safeInternalPath } from "@/lib/auth/safe-redirect"

/**
 * Open-redirect guard for `returnTo`-style parameters.
 *
 * Only same-origin app paths pass. The checks themselves live in
 * `safeInternalPath` (lib/auth/safe-redirect.ts), the one guard for every
 * redirect target: this copy used to reject a backslash but not a tab, so
 * `/\t/evil.com` — which the URL parser reads as `//evil.com` — got through.
 * A passing value comes back in its normalised form.
 *
 * Kept as the null-returning shape lib/billing.ts and the wallet edit/review
 * pages already use.
 */
export function sanitizeReturnPath(returnTo: string | null | undefined): string | null {
    // A successful result always starts with "/", so "" can only mean rejected.
    return safeInternalPath(returnTo, "") || null
}
