/**
 * admin.policywallet.gr shows the admin login and nothing else (owner request
 * 2026-12-23). Runs the real proxy(); the page list comes from app/, so a new
 * section cannot open on the admin host without failing here.
 */
import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const { getUserMock } = vi.hoisted(() => ({ getUserMock: vi.fn() }))
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: getUserMock } }) }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))

import { proxy } from "@/proxy"
import { adminDestination, claimHoldsAdmin, isAdminHost } from "@/lib/auth/admin-host"

const ORIGIN = "https://admin.policywallet.gr"
const session = (roles: string | null) =>
    getUserMock.mockResolvedValue({ data: { user: roles === null ? null : { id: "u1", app_metadata: { roles }, user_metadata: {} } } })
const visit = async (path: string, origin = ORIGIN) => {
    const res = await proxy(new NextRequest(`${origin}${path}`, { headers: { host: new URL(origin).host } }))
    return { status: res.status, to: res.headers.get("location"), res }
}
const sections = (root: string) => readdirSync(root).filter((n) => /^[a-z]/.test(n) && statSync(join(root, n)).isDirectory())

beforeEach(() => {
    getUserMock.mockReset()
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.policywallet.gr")
    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("PASSKEYS_ENABLED", "")
})

describe("the admin host", () => {
    it("is only admin. on the site's own domain", () => {
        const site = new URL("https://www.policywallet.gr")
        expect(isAdminHost("admin.policywallet.gr:443", site)).toBe(true)
        for (const h of ["www.policywallet.gr", "app.policywallet.gr", "admin.policywallet.gr.evil.com", "xadmin.policywallet.gr", null]) {
            expect(isAdminHost(h, site), String(h)).toBe(false)
        }
        expect(isAdminHost("admin.localhost:3000", new URL("http://localhost:3000"))).toBe(true)
    })

    it.each([null, "policyholder", "agent"])("opens no page but the login for %s", async (roles) => {
        session(roles)
        const form = await visit("/auth/signin")
        expect(form.status).toBe(200)
        expect(form.to).toBeNull()
        expect(form.res.headers.get("x-robots-tag")).toContain("noindex")
        expect((await visit("/")).to).toBe(`${ORIGIN}/auth/signin`)
        expect((await visit("/en")).to).toBe(`${ORIGIN}/auth/signin?lang=en`)

        const pages = [...sections("app/(protected)"), ...sections("app/(public)"), ...sections("app/auth").filter((n) => n !== "signin").map((n) => `auth/${n}`), "onboarding"]
        expect(pages.length).toBeGreaterThan(50)
        for (const page of pages) {
            if (page === "offline") continue // the service worker's precached page
            const { to } = await visit(`/${page}`)
            expect(to, page).toMatch(/^https:\/\/(admin\.policywallet\.gr\/auth\/signin|www\.policywallet\.gr\/)/)
        }
    })

    it("returns an admin to the console page they asked for", async () => {
        session(null)
        expect((await visit("/admin/users?page=2")).to).toBe(`${ORIGIN}/auth/signin?callbackUrl=${encodeURIComponent("/admin/users?page=2")}`)
        expect(adminDestination("/admin/users?page=2")).toBe("/admin/users?page=2")
        for (const elsewhere of ["", "/wallet", "/administrator"]) expect(adminDestination(elsewhere)).toBe("/admin/dashboard")
    })

    it.each(["admin", "policyholder,admin"])("takes a signed-in %s to the console", async (roles) => {
        session(roles)
        for (const p of ["/", "/en", "/auth/signin"]) expect((await visit(p)).to, p).toBe(`${ORIGIN}/admin/dashboard`)
        const page = await visit("/admin/dashboard")
        expect(page.status).toBe(200)
        expect(page.to).toBeNull()
        expect(page.res.headers.get("x-middleware-request-cookie")).toContain("pw_active_role=admin")
    })

    it("moves public pages to the public site and leaves APIs to their own guards", async () => {
        session(null)
        expect((await visit("/product")).to).toBe("https://www.policywallet.gr/product")
        expect((await visit("/api/auth/passkeys/login/options")).status).toBe(200)
    })

    it("changes nothing on the other hosts", async () => {
        session(null)
        expect((await visit("/", "https://www.policywallet.gr")).status).toBe(200)
        expect((await visit("/auth/signup", "https://app.policywallet.gr")).status).toBe(200)
        session("policyholder")
        expect((await visit("/auth/signin", "https://app.policywallet.gr")).to).toBe("https://app.policywallet.gr/dashboard")
    })

    it("matches whole roles only", () => {
        expect(claimHoldsAdmin("policyholder, Admin")).toBe(true)
        for (const c of ["", "administrator", "agent"]) expect(claimHoldsAdmin(c)).toBe(false)
    })
})
