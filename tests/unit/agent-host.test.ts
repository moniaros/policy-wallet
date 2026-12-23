/** agent.policywallet.gr is the agents' and brokers' way in (owner request 2026-12-23). */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))

import { proxy } from "@/proxy"
import { agentHostRedirect } from "@/lib/auth/agent-host"

const APP = "https://www.policywallet.gr"
const visit = async (path: string, host = "agent.policywallet.gr") => {
    const res = await proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }))
    return { status: res.status, to: res.headers.get("location") }
}

beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", APP)
    vi.stubEnv("NEXTAUTH_URL", APP)
    vi.stubEnv("VERCEL_ENV", "production")
})

describe("the agent host", () => {
    it.each([
        ["/", "/auth/signin?as=agent"],
        ["/en", "/auth/signin?lang=en&as=agent"],
        ["/auth/signin?callbackUrl=%2Frenewals", "/auth/signin?callbackUrl=%2Frenewals&as=agent"],
        ["/auth/signup", "/auth/signup/agent"],
        ["/auth/signup?role=policyholder&lang=en", "/auth/signup/agent?lang=en"],
        ["/auth/signup/agent", "/auth/signup/agent"],
        ["/dashboard/agent?x=1", "/dashboard/agent?x=1"],
        ["/pricing", "/pricing"],
    ])("%s goes to %s on the app's host", async (from, to) => {
        expect(await visit(from)).toEqual({ status: 307, to: `${APP}${to}` })
    })

    it("sends sign-ins to the host the OAuth callback and emails return to", () => {
        vi.stubEnv("NEXTAUTH_URL", "https://app.policywallet.gr")
        expect(agentHostRedirect({ host: "agent.policywallet.gr", pathname: "/", search: "" })).toBe("https://app.policywallet.gr/auth/signin?as=agent")
    })

    it("leaves APIs, host files and other hosts alone, and cannot loop", async () => {
        for (const p of ["/api/health", "/sw.js", "/robots.txt"]) expect((await visit(p)).to, p).toBeNull()
        expect((await visit("/", "www.policywallet.gr")).to).toBeNull()
        for (const host of ["agent.evil.com", "xagent.policywallet.gr", null]) expect(agentHostRedirect({ host, pathname: "/", search: "" })).toBeNull()
        expect(agentHostRedirect({ host: "agent.policywallet.gr", pathname: "/", search: "" }, "https://agent.policywallet.gr")).toBeNull()
    })
})
