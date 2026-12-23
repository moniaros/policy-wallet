/**
 * The public site answers on one host (GSC review 2026-12-23). The page list is
 * enumerated from app/(public), so a new public section cannot be left serving
 * duplicates on app.policywallet.gr without someone deciding it.
 */
import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { CANONICAL_HOST_SEGMENTS, canonicalHostRedirect } from "@/lib/seo/canonical-host"
import { marketingPages } from "@/lib/seo/marketing-pages"

const SITE = new URL("https://www.policywallet.gr")

/** Public sections that must keep working on whichever host was asked. */
const STAYS_PUT = new Set([
    "invite", // carries a one-time token
    "landing", // a redirect, not a page
    "offline", // the service worker's precached page is per host
    "styleguide", // 404 in production
])

const go = (host: string, pathname: string, extra: Partial<Parameters<typeof canonicalHostRedirect>[0]> = {}, site = SITE, indexable = true) =>
    canonicalHostRedirect({ host, method: "GET", pathname, search: "", fetchDest: null, ...extra }, site, indexable)

const unclassified = (sections: string[]) => sections.filter((s) => !CANONICAL_HOST_SEGMENTS.has(s) && !STAYS_PUT.has(s))

describe("canonicalHostRedirect", () => {
    it("classifies every section of app/(public)", () => {
        const root = "app/(public)"
        const onDisk = readdirSync(root).filter((name) => statSync(join(root, name)).isDirectory())
        expect(onDisk.length).toBeGreaterThan(15)
        expect(unclassified(onDisk)).toEqual([])
        expect(unclassified([...onDisk, "brand-new-section"]), "probe").toEqual(["brand-new-section"])
    })

    it("moves every indexable page from another policywallet.gr host to www", () => {
        for (const { path } of Object.values(marketingPages)) {
            for (const p of [path, `/en${path}`]) expect(go("app.policywallet.gr", p), p).toBe(`https://www.policywallet.gr${p}`)
        }
        // The admin host's own front page never gets here: tests/unit/admin-host.test.ts.
        expect(go("admin.policywallet.gr", "/product")).toBe("https://www.policywallet.gr/product")
        expect(go("policywallet.gr:443", "/guides/x", { search: "?utm_source=a" })).toBe("https://www.policywallet.gr/guides/x?utm_source=a")
    })

    it("never moves the app, sign-in, APIs, invitations or crawl files", () => {
        for (const p of ["/dashboard", "/wallet/abc", "/auth/signin", "/api/contact", "/invite/token", "/robots.txt", "/sitemap.xml", "/admin"]) {
            expect(go("app.policywallet.gr", p), p).toBeNull()
        }
    })

    it("leaves the canonical host, foreign hosts, previews and local servers alone", () => {
        expect(go("www.policywallet.gr", "/product")).toBeNull()
        for (const host of ["localhost:3000", "x.vercel.app", "evilpolicywallet.gr", "policywallet.gr.evil.com"]) {
            expect(go(host, "/product"), host).toBeNull()
        }
        expect(go("app.policywallet.gr", "/product", {}, SITE, false)).toBeNull()
        expect(go("app.policywallet.gr", "/product", {}, new URL("http://localhost:3000"))).toBeNull()
    })

    it("moves page loads only: not form posts, not Next's data fetches", () => {
        expect(go("app.policywallet.gr", "/contact", { method: "POST" })).toBeNull()
        expect(go("app.policywallet.gr", "/privacy", { fetchDest: "empty" })).toBeNull()
        expect(go("app.policywallet.gr", "/privacy", { fetchDest: "document" })).not.toBeNull()
    })
})
