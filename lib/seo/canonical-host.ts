import { getSiteUrl, isIndexableDeployment } from "@/lib/seo/site"

/**
 * One host for the public site.
 *
 * The same pages also answer on app.policywallet.gr (and on any other
 * subdomain pointed at this deployment). A canonical tag is only a hint:
 * Search Console showed Google indexing and ranking those copies next to the
 * www ones (GSC review 2026-12-23), so a public page asked for on another
 * policywallet.gr host is sent to the same page on the canonical host.
 */

/**
 * First path segments of the indexable public pages. "" is the home page.
 * tests/unit/canonical-host.test.ts enumerates app/(public) and fails when a
 * section is neither here nor in its list of deliberate exceptions.
 */
export const CANONICAL_HOST_SEGMENTS: ReadonlySet<string> = new Set([
    "", "en",
    "changelog", "company", "compare", "contact", "cookies", "for-agents", "guides",
    "intelligence", "lexiko", "loss-test", "methodology", "needs", "perks", "platform", "pricing",
    "privacy", "product", "solutions", "status", "subprocessors", "terms", "trust",
])

type HostRedirectInput = {
    /** The request's Host header (a port is ignored). */
    host: string | null
    method: string
    pathname: string
    search: string
    /** Sec-Fetch-Dest. Absent for crawlers; "empty" for an in-app data fetch. */
    fetchDest: string | null
}

/** The canonical URL to redirect to, or null to serve the request here. */
export function canonicalHostRedirect(
    { host, method, pathname, search, fetchDest }: HostRedirectInput,
    siteUrl: URL = getSiteUrl(),
    indexable: boolean = isIndexableDeployment(),
): string | null {
    if (!indexable) return null
    if (method !== "GET" && method !== "HEAD") return null
    // Next's client navigations fetch pages as data; a cross-origin redirect
    // there fails CORS. Only a page load, or a crawler, moves host.
    if (fetchDest && fetchDest !== "document") return null

    const canonicalHost = siteUrl.hostname
    if (!canonicalHost.startsWith("www.")) return null
    const domain = canonicalHost.slice("www.".length)
    const requestHost = (host ?? "").split(":")[0].toLowerCase()
    if (requestHost === canonicalHost) return null
    if (requestHost !== domain && !requestHost.endsWith(`.${domain}`)) return null

    if (!CANONICAL_HOST_SEGMENTS.has(pathname.split("/")[1] ?? "")) return null

    return `${siteUrl.origin}${pathname}${search}`
}
