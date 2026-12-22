import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const getUserMock = vi.hoisted(() => vi.fn())
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: getUserMock } }) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))

import { STEP_UP_COOKIE, issueStepUpToken } from "@/lib/auth/step-up"
import { ROUTE_OWNERSHIP, apiPathNeedsStepUp, proxy, stepUpRequired } from "@/proxy"
import inventory from "../../scripts/api-route-policy-inventory.json"

/**
 * PW-PROVENANCE-01 R-01 — the second factor is enforced in ONE place, for
 * EVERY protected route. The universe is the proxy's own ROUTE_OWNERSHIP table
 * (a concrete path per pattern, wildcards filled), not a list kept here: a
 * route added to the table is inside the gate the moment it is added. The
 * real proxy() runs end to end with a mocked session.
 *
 * Asserted: with the flag on and the enrolment claim set, every such path
 * without a valid step-up cookie is sent to /auth/step-up with its callback;
 * a valid cookie passes; a forged, foreign or expired one does not; the flag
 * off, or no claim, enforces nothing; /auth/* and /api/auth/* stay reachable —
 * they are how the person gets the cookie.
 */

const SUPABASE_USER_ID = "sb-user-1"
const PROTECTED_PATHS = ROUTE_OWNERSHIP.map(([pattern]) => "/" + pattern.split("/").filter(Boolean).map((s) => (s === "*" ? "x" : s)).join("/"))

function session(overrides: { passkeys?: number; role?: string } = {}) {
    getUserMock.mockResolvedValue({
        data: {
            user: {
                id: SUPABASE_USER_ID,
                email: "u@example.com",
                user_metadata: { role: overrides.role ?? "policyholder" },
                app_metadata: { passkeys: overrides.passkeys ?? 1 },
            },
        },
    })
}

const run = (path: string, cookie?: string) => {
    const req = new NextRequest(`http://localhost:3000${path}`, cookie ? { headers: { cookie: `${STEP_UP_COOKIE}=${cookie}` } } : undefined)
    return proxy(req)
}
const location = (res: Response) => res.headers.get("location") ?? ""

beforeEach(() => {
    getUserMock.mockReset()
    process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-for-step-up"
    process.env.PASSKEYS_ENABLED = "1"
})

describe("the step-up gate covers every route the ownership table names", () => {
    it("enumerates a non-trivial universe", () => {
        expect(PROTECTED_PATHS.length).toBeGreaterThan(10)
        expect(PROTECTED_PATHS).toContain("/wallet")
        expect(PROTECTED_PATHS).toContain("/admin")
    })

    for (const path of PROTECTED_PATHS) {
        it(`${path}: no cookie → /auth/step-up with the callback; a valid cookie → through`, async () => {
            session()
            const blocked = await run(path)
            expect(blocked.status, `${path} without cookie`).toBe(307)
            expect(location(blocked)).toContain("/auth/step-up?callbackUrl=" + encodeURIComponent(path))
            const passed = await run(path, await issueStepUpToken(SUPABASE_USER_ID))
            expect(location(passed), `${path} with cookie`).not.toContain("/auth/step-up")
        })
    }
})

/**
 * The API is behind the same factor. Pages were gated and the API was not, so a
 * password alone could download the full export — or delete the passkeys and
 * switch the second factor off. The universe is the route inventory, which CI
 * holds equal to the filesystem.
 */
describe("the step-up gate covers the signed-in API", () => {
    const GRANTS_PROOF = ["auth/passkeys/challenge/route.ts", "auth/passkeys/verify/route.ts"]
    const userRoutes = (inventory as { routes: { route: string; policy: { auth: { mode: string } } }[] }).routes
        .filter((r) => ["user", "role"].includes(r.policy.auth.mode) && !GRANTS_PROOF.includes(r.route) && !r.route.startsWith("v1/jobs/"))
        .map((r) => "/api/" + r.route.replace(/\/route\.ts$/, "").replace(/\[[^\]]+\]/g, "x"))

    it("enumerates a non-trivial universe, the credential routes included", () => {
        expect(userRoutes.length).toBeGreaterThan(40)
        expect(userRoutes).toEqual(expect.arrayContaining(["/api/v1/me/data-export", "/api/auth/passkeys", "/api/auth/passkeys/x", "/api/auth/passkeys/register"]))
    })

    it("each answers 403 without proof and passes with it", async () => {
        session()
        const proof = await issueStepUpToken(SUPABASE_USER_ID)
        for (const path of userRoutes) {
            const blocked = await run(path)
            expect(blocked.status, path).toBe(403)
            expect((await blocked.json()).error.code, path).toBe("STEP_UP_REQUIRED")
            expect((await run(path, proof)).status, path).not.toBe(403)
        }
    })

    it("asks nothing of an account without a passkey, or while the flag is off", async () => {
        session({ passkeys: 0 })
        expect((await run("/api/v1/me/data-export")).status).not.toBe(403)
        process.env.PASSKEYS_ENABLED = "0"
        session()
        expect((await run("/api/v1/me/data-export")).status).not.toBe(403)
    })

    it("only the challenge, its answer and the passkey sign-in are exempt", () => {
        for (const path of ["challenge", "verify", "login/options", "login/verify"]) expect(apiPathNeedsStepUp(`/api/auth/passkeys/${path}`)).toBe(false)
        for (const path of ["", "/options", "/register", "/some-id"]) expect(apiPathNeedsStepUp(`/api/auth/passkeys${path}`)).toBe(true)
    })
})

describe("what does not count as proof", () => {
    it("a forged, foreign or expired cookie is refused", async () => {
        session()
        const good = await issueStepUpToken(SUPABASE_USER_ID)
        expect(location(await run("/wallet", good.replace(/\.[^.]+$/, ".forged")))).toContain("/auth/step-up")
        expect(location(await run("/wallet", await issueStepUpToken("someone-else")))).toContain("/auth/step-up")
        const expired = await issueStepUpToken(SUPABASE_USER_ID, new Date(Date.now() - 13 * 60 * 60 * 1000))
        expect(location(await run("/wallet", expired))).toContain("/auth/step-up")
    })
})

describe("when nothing is enforced", () => {
    it("no enrolment claim → no gate; flag off → no gate even with the claim", async () => {
        session({ passkeys: 0 })
        expect(location(await run("/wallet"))).not.toContain("/auth/step-up")
        process.env.PASSKEYS_ENABLED = "0"
        session({ passkeys: 2 })
        expect(location(await run("/wallet"))).not.toContain("/auth/step-up")
    })

    it("the routes that GRANT the proof stay reachable: /auth/step-up and /api/auth/passkeys/*", async () => {
        session()
        expect(location(await run("/api/auth/passkeys/challenge"))).not.toContain("/auth/step-up")
        // The page itself answers — a signed-in person must be able to stand on it.
        const page = await run("/auth/step-up?callbackUrl=%2Fwallet")
        expect(page.status).toBe(200)
        expect(location(page)).toBe("")
    })
})

/**
 * Journeys audit A10. The assertion this file used to make about /auth/step-up
 * — that its second hop is not `/auth/step-up?callbackUrl=%2Fauth` — was TRUE of
 * an infinite loop: /wallet → /auth/step-up → /dashboard → /auth/step-up → …
 * A redirect can only be judged by where the chain ENDS, so these follow it.
 */
type Hop = { path: string; status: number }
async function follow(start: string, step: (path: string) => Promise<Response> = (p) => run(p), maxHops = 8): Promise<{ hops: Hop[]; looped: boolean }> {
    const hops: Hop[] = []
    const seen = new Set<string>()
    let path = start
    for (let i = 0; i < maxHops; i++) {
        const res = await step(path)
        hops.push({ path, status: res.status })
        const next = location(res)
        if (res.status < 300 || res.status >= 400 || !next) return { hops, looped: false }
        const url = new URL(next, "http://localhost:3000")
        path = url.pathname + url.search
        if (seen.has(path)) return { hops: [...hops, { path, status: 0 }], looped: true }
        seen.add(path)
    }
    return { hops, looped: true }
}

describe("the step-up redirect chain terminates on the step-up page", () => {
    it("/wallet with a passkey and no proof → /auth/step-up, which answers 200 and stays", async () => {
        session()
        const { hops, looped } = await follow("/wallet")
        expect(looped, JSON.stringify(hops)).toBe(false)
        expect(hops.at(-1)).toEqual({ path: "/auth/step-up?callbackUrl=%2Fwallet", status: 200 })
    })

    it("every protected route ends on the step-up page with its own callback — never in a loop", async () => {
        session()
        for (const path of PROTECTED_PATHS) {
            const { hops, looped } = await follow(path)
            expect(looped, `${path}: ${JSON.stringify(hops)}`).toBe(false)
            expect(hops.at(-1), path).toEqual({ path: "/auth/step-up?callbackUrl=" + encodeURIComponent(path), status: 200 })
        }
    })

    it("probe: the follower reports the A10 loop shape as a loop, not as an answer", async () => {
        // The pre-fix proxy, reduced to its two rules: the gate sends a page to
        // step-up, and the signed-in rule sends step-up to the dashboard.
        const oldProxy = async (path: string) => {
            const target = path.startsWith("/auth/") ? "/dashboard" : `/auth/step-up?callbackUrl=${encodeURIComponent(path)}`
            return new Response(null, { status: 307, headers: { location: `http://localhost:3000${target}` } })
        }
        const { looped } = await follow("/wallet", oldProxy)
        expect(looped).toBe(true)
    })
})

describe("signed-in people can still recover a password (journeys audit A9)", () => {
    beforeEach(() => {
        process.env.PASSKEYS_ENABLED = "0"
    })

    it("/auth/forgot-password and /auth/reset-password answer a signed-in visitor instead of bouncing", async () => {
        session({ passkeys: 0 })
        for (const path of ["/auth/forgot-password", "/auth/reset-password?token=t&email=u%40example.com"]) {
            const res = await run(path)
            expect(res.status, path).toBe(200)
            expect(location(res), path).toBe("")
        }
    })

    it("the sign-in and sign-up forms still send a signed-in visitor home", async () => {
        session({ passkeys: 0 })
        for (const path of ["/auth/signin", "/auth/signup"]) {
            const res = await run(path)
            expect(res.status, path).toBe(307)
            expect(location(res), path).toContain("/dashboard")
        }
    })

    it("matches whole segments: a lookalike path is not exempt", async () => {
        const { isSignedInAuthPath } = await import("@/proxy")
        expect(isSignedInAuthPath("/auth/step-up")).toBe(true)
        expect(isSignedInAuthPath("/auth/reset-password")).toBe(true)
        expect(isSignedInAuthPath("/auth/step-upgrade")).toBe(false)
        expect(isSignedInAuthPath("/auth/signin")).toBe(false)
    })
})

describe("what the gate consults", () => {
    it("probe — stepUpRequired is what the gate consults: claim + no cookie is true, claim + cookie is false", async () => {
        const user = { id: SUPABASE_USER_ID, app_metadata: { passkeys: 1 } }
        expect(await stepUpRequired(new NextRequest("http://localhost:3000/wallet"), user)).toBe(true)
        const req = new NextRequest("http://localhost:3000/wallet", { headers: { cookie: `${STEP_UP_COOKIE}=${await issueStepUpToken(SUPABASE_USER_ID)}` } })
        expect(await stepUpRequired(req, user)).toBe(false)
    })
})
