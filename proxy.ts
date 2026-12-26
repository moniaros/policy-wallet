import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { STEP_UP_COOKIE, verifyStepUpToken } from "@/lib/auth/step-up"
import { rateLimit } from "@/lib/rate-limit"
import { getPostLoginRedirectByRole, resolveRequestRole, sessionRoleClaim, type AppRole } from "@/lib/auth/role-routing"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { adminHostRedirect, claimHoldsAdmin, isAdminHost, isAdminHostFrontPage } from "@/lib/auth/admin-host"
import { agentHostRedirect } from "@/lib/auth/agent-host"
import { canonicalHostRedirect } from "@/lib/seo/canonical-host"
import { isIndexableDeployment } from "@/lib/seo/site"
import { redactCredentials } from "@/lib/observability/sentry-scrub"

// ---------------------------------------------------------------------------
// Role ownership of authenticated routes — ONE declared table, matched on
// whole path segments, most specific pattern wins.
//
// This replaced two prefix arrays (`agentRoutes` / `policyholderRoutes`) plus
// hand-written exception guards. A raw `startsWith` cannot say "this child
// belongs to a different role than its parent": /insights/risk-profile (B2C —
// it reads the caller's OWN policyholderProfile) starts with /insights (the
// adviser's book), so every policyholder was bounced to /dashboard and the
// surface was unreachable; /wallet/[id]/review (agent-only extraction review,
// linked from the agent customer-policy page) starts with /wallet, so agents
// were bounced off it to /dashboard/agent. The identical collision had
// already been found for /dashboard vs /dashboard/agent and patched with a
// special case — the flaw was the RULE, so the rule changed instead of a
// third exception growing beside the first two.
//
// Semantics:
//   - A pattern matches when each of its segments equals the corresponding
//     leading segment of the request path: "/insights" matches /insights and
//     /insights/book, never /insightsfoo. "*" matches exactly one segment of
//     any value.
//   - The most specific match decides the owner: most segments wins, and on
//     equal length the one with fewer wildcards. A child's row therefore
//     overrides its parent's — that is the whole mechanism.
//   - No match means the proxy imposes no role gate and the surface gates
//     itself underneath (defense in depth — layouts, requireApiUser,
//     getPolicyAccess). "shared" declares that explicitly for a child inside
//     an owned tree, should one ever need carving out.
//   - Admins are never bounced (unchanged): agent/policyholder hitting an
//     "admin"-owned tree go to their own home.
//
// Ownership follows docs/transformation/SURFACES.md, and
// tests/unit/route-ownership-surfaces.test.ts enumerates that document to
// assert every route stays reachable by the role that owns it — the next
// parent/child collision fails CI instead of stranding a surface in
// production.

export type RouteOwner = "policyholder" | "agent" | "admin"

export const ROUTE_OWNERSHIP: ReadonlyArray<readonly [pattern: string, owner: RouteOwner | "shared"]> = [
    ["/dashboard", "policyholder"],
    ["/dashboard/agent", "agent"],
    // Legacy redirect to /dashboard (handled before the role gate runs, so an
    // agent takes two hops: /home → /dashboard → /dashboard/agent).
    ["/home", "policyholder"],
    ["/wallet", "policyholder"],
    // Agent-only extraction review under the policyholder's wallet tree.
    ["/wallet/*/review", "agent"],
    // §4.2: «Η προστασία μου» — absorbed /branches, /insights/risk-profile
    // and /coverage-insights (all removed by V2-P2-03).
    ["/protection", "policyholder"],
    ["/wellness", "policyholder"],
    ["/incident", "policyholder"],
    // Shared /agent tree: the exact page is the customer's "My Agent" view;
    // the children are the agent's own tools.
    ["/agent", "policyholder"],
    ["/agent/settings", "agent"],
    ["/agent/pricing", "agent"],
    ["/customers", "agent"],
    ["/opportunities", "agent"],
    ["/renewals", "agent"],
    ["/commissions", "agent"],
    ["/questionnaires", "agent"],
    ["/tasks", "agent"],
    // The CHILD is the customer's: /tasks/[id] is the questionnaire answer form
    // an advisor sends (sendQuestionnaire → notification → /tasks/{id}); the
    // page itself 404s anyone but the recipient. Owned by the parent, every
    // policyholder was bounced to /dashboard and no questionnaire could be
    // answered (journeys audit A8).
    ["/tasks/*", "policyholder"],
    // The adviser's book. (/insights/risk-profile, the customer's own child
    // route that once carved an exception here, was removed by V2-P2-03 —
    // its content lives at /protection?lens=risk.)
    ["/insights", "agent"],
    ["/team", "agent"],
    ["/market-desk", "agent"],
    ["/admin", "admin"],
]

/**
 * First path segments that belong to the signed-in app (or are private files).
 * An anonymous request for a non-public path is sent to sign-in ONLY when it
 * starts with one of these; anything else does not exist, so it falls through
 * to the real 404. Redirecting EVERY unknown path to /auth/signin (a
 * robots-disallowed URL) made crawlers record "redirect to blocked" instead of
 * 404 and sent /llms.txt and /.well-known/* to a login form (SEO review
 * 2026-10 S2). Pages still guard themselves (layouts call
 * getAuthenticatedUser); tests/unit/proxy-app-segments.test.ts enumerates
 * app/(protected) and fails when a section is missing here.
 */
export const APP_SEGMENTS: ReadonlySet<string> = new Set([
    // app/(protected)/*
    "account", "activity", "admin", "agent", "benefits", "collaboration", "commissions",
    "consent", "coverage", "customers", "dashboard", "help", "home", "incident", "insights", "market-desk",
    "notifications", "opportunities", "protection", "questionnaires", "recommendations",
    "renewals", "review", "tasks", "team", "upgrade", "wallet", "wellness",
    // other signed-in trees and private files
    "onboarding", "api", "api-docs", "uploads",
])

export function isAppPath(pathname: string): boolean {
    return APP_SEGMENTS.has(pathname.split("/")[1] ?? "")
}

/**
 * Owner of the most specific ROUTE_OWNERSHIP pattern matching `pathname`, or
 * null when nothing matches. "shared" also resolves to null — both mean the
 * proxy imposes no role gate here.
 */
export function resolveRouteOwner(pathname: string, table: typeof ROUTE_OWNERSHIP = ROUTE_OWNERSHIP): RouteOwner | null {
    const segments = pathname.split("/").filter(Boolean)
    let bestOwner: RouteOwner | "shared" | null = null
    let bestLength = -1
    let bestWildcards = Number.MAX_SAFE_INTEGER
    for (const [pattern, owner] of table) {
        const patternSegments = pattern.split("/").filter(Boolean)
        if (patternSegments.length > segments.length) continue
        let wildcards = 0
        let matches = true
        for (let i = 0; i < patternSegments.length; i++) {
            if (patternSegments[i] === "*") {
                wildcards += 1
            } else if (patternSegments[i] !== segments[i]) {
                matches = false
                break
            }
        }
        if (!matches) continue
        if (
            patternSegments.length > bestLength ||
            (patternSegments.length === bestLength && wildcards < bestWildcards)
        ) {
            bestOwner = owner
            bestLength = patternSegments.length
            bestWildcards = wildcards
        }
    }
    return bestOwner === "shared" ? null : bestOwner
}

/**
 * The role-gate decision for an authenticated request: the path to bounce to,
 * or null to let the request through. Pure — the route-ownership guard test
 * drives this directly, and proxy() below does nothing but obey it. `table`
 * exists for the guards' probes (a pre-fix ownership table must bounce what the
 * fix made reachable); the proxy always uses ROUTE_OWNERSHIP.
 */
export function decideRoleRedirect(
    pathname: string,
    role: AppRole,
    table: typeof ROUTE_OWNERSHIP = ROUTE_OWNERSHIP
): "/dashboard" | "/dashboard/agent" | null {
    // Admins pass everywhere, including their own /admin tree (unchanged from
    // the old guards).
    if (role === "admin") return null
    const owner = resolveRouteOwner(pathname, table)
    if (owner === null || owner === role) return null
    return role === "agent" ? "/dashboard/agent" : "/dashboard"
}

/**
 * The /auth pages a SIGNED-IN person must still be able to open. Every other
 * /auth page is a sign-in or sign-up form, so a signed-in visitor there is sent
 * to their home instead.
 *
 * Until Nov 2026 only verify-email and the signup confirmation were exempt
 * (journeys audit A9/A10), and the rule sent everyone else home:
 *   - Settings → «Ξεχάσατε τον κωδικό» links to /auth/forgot-password, and a
 *     reset link opened in a browser that is still signed in lands on
 *     /auth/reset-password — both bounced to /dashboard, so a signed-in person
 *     could not reset (and an OAuth-only account could not set) a password;
 *   - /auth/step-up is where the passkey gate SENDS a signed-in person, so with
 *     passkeys on it bounced to /dashboard, which sent them back to step-up:
 *     an infinite redirect loop for everyone with a passkey enrolled.
 * Whole path segments, never a raw prefix.
 */
export const SIGNED_IN_AUTH_PATHS = [
    "/auth/verify-email",
    "/auth/signup/confirmation",
    "/auth/forgot-password",
    "/auth/reset-password",
    "/auth/step-up",
    // A session over a row nobody has claimed is sent here to complete it
    // (lib/auth-helpers.ts; security review 2026-11-25, C1).
    "/auth/claim",
] as const

export function isSignedInAuthPath(pathname: string): boolean {
    return SIGNED_IN_AUTH_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

/** The claim the passkey enrolment writes; read here without a database round trip. */
export function passkeysEnrolled(user: { app_metadata?: Record<string, unknown> | null } | null | undefined): boolean {
    const n = Number(user?.app_metadata?.passkeys ?? 0)
    return Number.isFinite(n) && n > 0
}

/** The passkey routes that GRANT the proof (or start a session with one). Every other one manages credentials. */
const STEP_UP_GRANTING_PATHS = ["/api/auth/passkeys/challenge", "/api/auth/passkeys/verify", "/api/auth/passkeys/login/"]
export function apiPathNeedsStepUp(pathname: string): boolean {
    if (!pathname.startsWith("/api/auth/")) return pathname.startsWith("/api/")
    return pathname.startsWith("/api/auth/passkeys") && !STEP_UP_GRANTING_PATHS.some((path) => pathname.startsWith(path))
}

/**
 * True when the request must be sent to /auth/step-up: the flag is on, the
 * person has a passkey enrolled, and this browser carries no valid proof.
 */
export async function stepUpRequired(
    request: NextRequest,
    user: { id: string; app_metadata?: Record<string, unknown> | null } | null | undefined
): Promise<boolean> {
    if (process.env.PASSKEYS_ENABLED !== "1") return false
    if (!user || !passkeysEnrolled(user)) return false
    const token = request.cookies.get(STEP_UP_COOKIE)?.value
    return !(await verifyStepUpToken(token, user.id))
}

export async function proxy(request: NextRequest) {
    const { nextUrl } = request

    // agent.policywallet.gr forwards to the agent sign-in on the app's own host.
    // Temporary (307), so no browser keeps an old answer if this ever changes.
    const agentTarget = agentHostRedirect({ host: request.headers.get("host"), pathname: nextUrl.pathname, search: nextUrl.search })
    if (agentTarget) return NextResponse.redirect(agentTarget, 307)

    // admin.policywallet.gr serves the admin sign-in and the console only. Its
    // front page is that sign-in, so it must not move to the public site.
    const onAdminHost = isAdminHost(request.headers.get("host"))
    // Someone who holds several roles is here as an admin. Navigation only: the
    // cookie counts for nothing unless the session actually holds the role.
    if (onAdminHost) request.cookies.set(ACTIVE_ROLE_COOKIE, "admin")

    // Public pages live on one host. Before the session work: the answer does
    // not depend on who is asking.
    const canonicalUrl = onAdminHost && isAdminHostFrontPage(nextUrl.pathname) ? null : canonicalHostRedirect({
        host: request.headers.get("host"),
        method: request.method,
        pathname: nextUrl.pathname,
        search: nextUrl.search,
        fetchDest: request.headers.get("sec-fetch-dest"),
    })
    if (canonicalUrl) return NextResponse.redirect(canonicalUrl, 308)

    // Rate limit API routes (except stripe webhooks)
    if (nextUrl.pathname.startsWith("/api/") && !nextUrl.pathname.includes("/stripe/webhook")) {
        // @ts-expect-error request.ip can be undefined depending on runtime adapter.
        const ip = request.ip || request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "127.0.0.1"
        const limitCheck = await rateLimit(ip, 60, 60000)
        if (!limitCheck.success) {
            return new NextResponse(
                JSON.stringify({ error: { code: "TOO_MANY_REQUESTS", message: "Global rate limit exceeded. Please try again later." } }),
                { status: 429, headers: { "Content-Type": "application/json" } }
            )
        }
    }

    let response = NextResponse.next({
        request: {
            headers: request.headers,
        },
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            // Spec v2 §19.1 step 4: the cookie lives 30 days. The refresh
            // token's own lifetime is a Supabase dashboard setting the owner keeps
            // in step with this; the cookie is the client-side half of «no
            // re-authentication within 30 days of inactivity».
            cookieOptions: { maxAge: 60 * 60 * 24 * 30 },
            // ONE cookie adapter shape, the same one `lib/supabase/server.ts`
            // uses. This was the legacy per-name `get`/`set`/`remove` trio, and
            // it was broken in two independent ways that compounded:
            //
            //   1. Supabase CHUNKS an auth cookie past ~3.2KB into
            //      `sb-<ref>-auth-token.0`, `.1`, … A `get(name)` reads the one
            //      cookie it was asked for and can never reassemble the chunks,
            //      so the library received a truncated value. That is the
            //      production `TypeError: Cannot create property 'user' on
            //      string '{"access_token":…'` — `_recoverAndRefresh` got a raw
            //      string where a parsed session belonged.
            //   2. `set` rebuilt `response` from scratch on EVERY call, so
            //      writing a chunked session discarded the cookie written by the
            //      previous call and only the last chunk survived onto the
            //      response — which persisted the broken state for the next
            //      request to trip over.
            //
            // Only an account whose serialised session clears the chunking
            // threshold hits it, which is why it read as one user's problem
            // rather than a middleware bug. Rebuild the response ONCE, after
            // the whole batch.
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    response = NextResponse.next({ request })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        response.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    // SEC-01. `getUser()` can THROW, and its throw is the leak.
    //
    // `_recoverAndRefresh` interpolates the entire session into the error
    // message, so an escaping throw hands the platform's log sink a live access
    // token and a live refresh token. That happened eight times before this
    // catch existed: the message went to the Vercel runtime log verbatim,
    // where it is neither redactable nor deletable.
    //
    // Nothing here is a place to be clever about the error. Anonymous is the
    // correct and safe interpretation of "we could not establish a session" —
    // the caller gets the signin redirect the rest of this function already
    // knows how to produce, and the reason is recorded WITHOUT its payload.
    let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] = null
    try {
        const result = await supabase.auth.getUser()
        user = result.data.user
    } catch (error) {
        console.error(
            "[proxy] session could not be resolved; treating request as anonymous:",
            redactCredentials(error instanceof Error ? error.message : String(error))
        )
    }
    const isLoggedIn = Boolean(user)

    const isApiAuthRoute = nextUrl.pathname.startsWith("/api/auth")

    const publicPrefixes = [
        // Per-section sitemaps (app/sitemaps): crawl infrastructure.
        "/sitemaps/",
        // Vercel's own injected assets (/_vercel/insights/script.js,
        // /_vercel/speed-insights/…). Unallowlisted they 307 to signin and
        // analytics silently never loads — same failure shape as the cron
        // 307 trap, only visible in a real browser against production.
        "/_vercel",
        "/product",
        "/solutions",
        "/intelligence",
        "/guides",
        // Insurance glossary hub + term pages (/lexiko, /lexiko/<term>) — public
        // AEO content; without this the proxy 307s crawlers to signin.
        "/lexiko",
        // The public needs check. The whole point of the page is that a
        // stranger can use it before deciding anything, so a signin redirect
        // here would remove the only ungated thing on the site.
        "/needs",
        // The public loss test, for the same reason.
        "/loss-test",
        "/auth",
        "/api/auth",
        // English marketing-page variants (/en/product, /en/pricing, …)
        "/en/",
        // Cookie consent from anonymous visitors — POST /api/v1/consents and
        // GET /api/v1/consents/current, hence a PREFIX rather than an exact
        // entry. Same class as the cron trap: the route inventory declares
        // both `auth: public` with a rate limit, CI enforces that, and the
        // proxy still 307'd them to signin, so the banner's POST died as a 405
        // on every page of the site. The visitor's CHOICE was never lost (the
        // banner writes the cookie and emits the change before the fetch) —
        // what was missing is the server-side record GDPR Art. 7(1) wants.
        // Both routes rate-limit and zod-validate themselves.
        "/api/v1/consents",
        // Invite redemption: anonymous recipients must reach the token page,
        // which itself redirects them to signup with the invite pre-filled.
        // Blocking this here bounced every agent→client invite to signin.
        "/invite/",
        // Scheduled jobs (Vercel Cron) + QStash workers. Cron requests carry no
        // Supabase session, so without this the proxy 307-redirected every
        // firing to /auth/signin — a redirect Vercel counts as a "successful"
        // ping — silently killing the renewal ladder and all lifecycle emails.
        // Each route self-authenticates (CRON_SECRET / QStash signature / admin
        // role), same defense-in-depth as the Stripe webhooks below.
        "/api/v1/jobs/",
    ]
    const publicExactRoutes = [
        // Declared auth:"public" in the route-policy inventory, but it was never
        // allowlisted here — so an uptime probe got a 307 to /auth/signin, which
        // a load balancer reads as either "up" (it followed the redirect) or
        // "down". A health check behind a login wall checks nothing.
        "/api/health",
        // Served by the service worker when the network is gone (spec v2 §18.1);
        // it must be fetchable without a session so the worker can precache it.
        "/offline",
        "/",
        "/en",
        "/terms",
        "/privacy",
        // Legal set: cookie policy + subprocessors list must be reachable
        // anonymously (linked from the privacy policy and the public footer).
        "/cookies",
        "/subprocessors",
        "/pricing",
        // Honest comparison against the alternatives a Greek household
        // actually has. Linked from the homepage and the footer, so it must be
        // reachable anonymously or every visitor hits a login wall.
        "/compare",
        "/trust",
        // PW-CONTENT-01 Goal 7: the public trust pages (Greek and their /en pairs).
        "/methodology",
        "/changelog",
        "/status",
        "/en/methodology",
        "/en/changelog",
        "/en/status",
        "/platform",
        "/company",
        "/contact",
        "/for-agents",
        // Partner-benefits marketing page (404s until the first live partner).
        "/perks",
        "/landing",
    // Grafí living styleguide — the page itself 404s in production builds.
    "/styleguide",
        "/api/contact",
        "/api/v1/contact",
        // Anonymous newsletter capture from the public footer — without this entry
        // the proxy 307s the POST to signin and every lead is dropped. (Replaces the
        // old /api/v1/landing/waitlist HubSpot route, which is gone.) The route
        // rate-limits + zod-validates itself.
        "/api/v1/newsletter/subscribe",
        // «Tell me when it opens» on the public pricing cards. Same reasons.
        "/api/v1/plan-opening",
        // Stripe webhooks: anonymous POSTs from Stripe's servers — a signin
        // redirect here silently kills event delivery. The routes verify the
        // Stripe-Signature header themselves (defense in depth).
        "/api/v1/billing/webhook",
        "/api/v1/billing/intelligence/webhook",
        "/api/stripe/webhook",
        // Crawl infrastructure + link previews: redirecting these to the
        // sign-in page hides the whole site from search and AI crawlers
        // (SEO audit, critical finding #1).
        "/robots.txt",
        "/sitemap.xml",
        // The AI-engine map (llmstxt.org) — public for signed-in visitors too,
        // so a step-up never stands between a crawler and it.
        "/llms.txt",
        "/opengraph-image",
        // The English link-preview card. A separate stable route because Next
        // hashes NESTED metadata routes per build, so /en/opengraph-image
        // could never be referenced from metadata. Without this entry the
        // proxy fails closed and every English share loses its preview.
        "/opengraph-image-en",
        "/twitter-image",
        // PWA service worker + Sentry browser tunnel for anonymous visitors
        "/sw.js",
        "/monitoring",
    ]
    const isPublicRoute =
        publicExactRoutes.includes(nextUrl.pathname) ||
        publicPrefixes.some((prefix) => nextUrl.pathname.startsWith(prefix))

    const isAuthRoute = nextUrl.pathname.startsWith("/auth")

    // The second factor covers the API as well as the pages. A password alone
    // used to be enough for the data export, and for removing the very passkeys
    // that asked for the second factor. No redirect here: a fetch cannot follow
    // one to a page, so it gets a code instead.
    // The jobs are public for the scheduler, which has no session; an admin who
    // starts one by hand does, and owes the same proof as on /admin.
    const isJobRoute = nextUrl.pathname.startsWith("/api/v1/jobs/")
    const apiNeedsStepUp = apiPathNeedsStepUp(nextUrl.pathname) && (isApiAuthRoute || isJobRoute || !isPublicRoute)
    if (isLoggedIn && apiNeedsStepUp && await stepUpRequired(request, user)) {
        return NextResponse.json({ error: { code: "STEP_UP_REQUIRED", message: "Passkey confirmation required" } }, { status: 403 })
    }

    if (isApiAuthRoute) {
        return response
    }

    if (onAdminHost && !nextUrl.pathname.startsWith("/api/")) {
        const isAdmin = claimHoldsAdmin(sessionRoleClaim(user))
        const target = adminHostRedirect({ pathname: nextUrl.pathname, search: nextUrl.search, isAdmin })
        if (target) return NextResponse.redirect(new URL(target, nextUrl))
        // A sign-in form is not a search result.
        response.headers.set("X-Robots-Tag", "noindex, nofollow")
        // Anyone else stops here, signed in or not. The rules below would send
        // a signed-in customer from the form to /dashboard, and back again.
        if (!isAdmin) return response
    }

    if (isAuthRoute && isLoggedIn && !isSignedInAuthPath(nextUrl.pathname)) {
        const roleRoute = getPostLoginRedirectByRole(sessionRoleClaim(user))
        return NextResponse.redirect(new URL(roleRoute, nextUrl))
    }

    if (nextUrl.pathname.startsWith("/admin") && !isLoggedIn) {
        const encodedCallbackUrl = encodeURIComponent(nextUrl.pathname + nextUrl.search)
        return NextResponse.redirect(new URL(`/auth/signin?callbackUrl=${encodedCallbackUrl}`, nextUrl))
    }

    if (!isLoggedIn && !isPublicRoute && isAppPath(nextUrl.pathname)) {
        let callbackUrl = nextUrl.pathname
        if (nextUrl.search) {
            callbackUrl += nextUrl.search
        }

        const encodedCallbackUrl = encodeURIComponent(callbackUrl)
        const signin = new URL(`/auth/signin?callbackUrl=${encodedCallbackUrl}`, nextUrl)
        if (nextUrl.searchParams.get("lang") === "en") signin.searchParams.set("lang", "en")
        return NextResponse.redirect(signin)
    }

    // PW-PROVENANCE-01 R-01 — the second factor. A signed-in person whose
    // Supabase `app_metadata.passkeys` claim says a passkey is enrolled (the
    // enrolment writes it; server-only, never user-editable) must present it
    // once per browser per twelve hours before any non-public page. The proof
    // is the signed step-up cookie; a missing, forged, foreign or expired one
    // sends them to /auth/step-up and back. Nothing is enforced while the flag
    // is off — that is the break-glass for a lost authenticator.
    if (isLoggedIn && !isPublicRoute && !nextUrl.pathname.startsWith("/api/") && await stepUpRequired(request, user)) {
        const encodedCallbackUrl = encodeURIComponent(nextUrl.pathname + nextUrl.search)
        return NextResponse.redirect(new URL(`/auth/step-up?callbackUrl=${encodedCallbackUrl}`, nextUrl))
    }

    // Canonical dashboard URL. /home and /dashboard rendered the SAME policyholder
    // dashboard, splitting analytics and breaking nav active-state (the sidebar
    // links to /dashboard, so /home visitors saw nothing highlighted). The page
    // component now lives at dashboard/PolicyholderHome.tsx. Doing this here
    // rather than with redirect() in the page gives a real 307 before any render
    // — a page-level redirect streams inside the RSC payload as a 200.
    if (nextUrl.pathname === "/home" || nextUrl.pathname === "/home/") {
        return NextResponse.redirect(new URL(`/dashboard${nextUrl.search}`, nextUrl))
    }

    // §4.2: /coverage → «Η προστασία μου». Here, not in the page, for the reason
    // the comment above gives — and this one is the proof of it. The page
    // `app/(protected)/coverage/page.tsx` calls redirect("/protection") and has
    // been answering **200** with `NEXT_REDIRECT` serialised into the body: the
    // customer got the app shell with an empty content area instead of arriving.
    // /home looked healthy only because the proxy already owned that path, which
    // hid the defect for the one legacy redirect that did not.
    if (nextUrl.pathname === "/coverage" || nextUrl.pathname === "/coverage/") {
        return NextResponse.redirect(new URL(`/protection${nextUrl.search}`, nextUrl))
    }

    // Role-based route protection for authenticated users — the decision is
    // decideRoleRedirect's alone (see above); this block only executes it.
    if (isLoggedIn && user) {
        const userRole = resolveRequestRole(user, request.cookies.get(ACTIVE_ROLE_COOKIE)?.value)
        const bounceTo = decideRoleRedirect(nextUrl.pathname, userRole)
        if (bounceTo) {
            return NextResponse.redirect(new URL(bounceTo, nextUrl))
        }
    }

    // Preview/branch deploys must never be indexed — belt (this header) and
    // braces (the robots meta tag from app/layout.tsx + robots.txt disallow).
    if (!isIndexableDeployment()) {
        response.headers.set("X-Robots-Tag", "noindex, nofollow")
    }

    return response
}

export const config = {
    // Static media, fonts and the Sentry browser tunnel never reach the proxy:
    // each request it runs costs an invocation and, with a session cookie, a
    // Supabase Auth round trip, and none of these is a page whose access depends
    // on who is asking (platform-costs audit 2026-11-25, B9). Pages and API
    // routes are matched exactly as before.
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico|manifest.json|monitoring|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|mp4|webm|woff2?|ttf|otf)$).*)",
    ],
}
