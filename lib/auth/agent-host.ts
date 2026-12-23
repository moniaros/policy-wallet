import { getSiteUrl } from "@/lib/seo/site"
import { isHostFile, isSiteSubdomain } from "@/lib/auth/admin-host"

/**
 * agent.policywallet.gr is the address agents and brokers are given to sign in
 * and sign up (owner request 2026-12-23). It is a door, not a second copy of
 * the app: it forwards to the host where sessions live. The Google callback and
 * every emailed link return to that host, and cookies do not cross hosts, so a
 * sign-in begun on agent. would finish without its session.
 */

/** The sign-in page in its agent version: agent copy, agent sign-up, agent Google role. */
export const AGENT_SIGN_IN = "/auth/signin?as=agent"

/** Where OAuth callbacks and emailed links return (app/auth/social/actions.ts). */
function appOrigin(): string {
    return process.env.NEXTAUTH_URL ? new URL(process.env.NEXTAUTH_URL).origin : getSiteUrl().origin
}

/** The URL to forward a request on the agent host to, or null to serve it here. */
export function agentHostRedirect(
    { host, pathname, search }: { host: string | null; pathname: string; search: string },
    origin: string = appOrigin(),
): string | null {
    if (!isSiteSubdomain("agent", host) || isSiteSubdomain("agent", new URL(origin).host)) return null
    // An API caller may not follow a redirect to another host.
    if (pathname.startsWith("/api/") || isHostFile(pathname)) return null

    const params = new URLSearchParams(search)
    if (pathname === "/en" || pathname === "/en/") params.set("lang", "en")
    const to = (path: string) => `${origin}${path}${params.size ? `?${params}` : ""}`

    if (["/", "/en", "/en/", "/auth/signin"].includes(pathname)) {
        params.set("as", "agent")
        return to("/auth/signin")
    }
    // A bare sign-up here means an agent's, never the policyholder default.
    if (pathname === "/auth/signup") {
        params.delete("role")
        return to("/auth/signup/agent")
    }
    return `${origin}${pathname}${search}`
}
