import { getSiteUrl } from "@/lib/seo/site"

/**
 * admin.policywallet.gr is the door to the admin console and nothing else
 * (owner request 2026-12-23). Someone who is not a signed-in admin gets one
 * page there, the admin sign-in. The app and the marketing site stay on their
 * own hosts.
 *
 * This is routing, never authorization: the console still checks the database
 * role in app/(protected)/admin/layout.tsx and in every admin action.
 */

export const ADMIN_HOME = "/admin/dashboard"
const SIGN_IN = "/auth/signin"

/** `<label>.` in front of the site's own domain; `<label>.localhost` in local work. */
export function isSiteSubdomain(label: string, host: string | null | undefined, siteUrl: URL = getSiteUrl()): boolean {
    const domain = siteUrl.hostname.replace(/^(?:www|app)\./, "")
    return (host ?? "").split(":")[0].toLowerCase() === `${label}.${domain}`
}

export function isAdminHost(host: string | null | undefined, siteUrl: URL = getSiteUrl()): boolean {
    return isSiteSubdomain("admin", host, siteUrl)
}

/** Files a browser or crawler asks for by itself, on any host. */
export function isHostFile(pathname: string): boolean {
    return pathname === "/robots.txt" || pathname === "/sw.js" || pathname === "/offline" || pathname.startsWith("/_vercel/")
}

/** The front page in either language: here it is the login, not the marketing home. */
export function isAdminHostFrontPage(pathname: string): boolean {
    return pathname === "/" || pathname === "/en" || pathname === "/en/"
}

/**
 * Where a page request on the admin host goes instead, or null to serve it.
 * APIs are not pages: they answer with their own guards and never reach this.
 */
export function adminHostRedirect(
    { pathname, search, isAdmin }: { pathname: string; search: string; isAdmin: boolean },
): string | null {
    if (isAdmin) return isAdminHostFrontPage(pathname) || pathname === SIGN_IN ? ADMIN_HOME : null
    if (pathname === SIGN_IN || isHostFile(pathname)) return null

    const params = new URLSearchParams()
    if (pathname.startsWith("/admin/")) params.set("callbackUrl", pathname + search)
    if (pathname.startsWith("/en") || new URLSearchParams(search).get("lang") === "en") params.set("lang", "en")
    const query = params.toString()
    return query ? `${SIGN_IN}?${query}` : SIGN_IN
}

/** After an admin signs in here: the console page they asked for, else its home. */
export function adminDestination(callbackUrl: string): string {
    return callbackUrl.startsWith("/admin/") ? callbackUrl : ADMIN_HOME
}

/** Whole-role match on the session's comma-separated claim. */
export function claimHoldsAdmin(claim: string): boolean {
    return claim.toLowerCase().split(",").some((part) => part.trim() === "admin")
}
