import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"

/**
 * What the proxy runs on (platform-costs audit 2026-11-25, B9). Static media,
 * fonts and the Sentry tunnel skip it; every page and API route — public or
 * not — still goes through it, because that is where the sign-in gate lives.
 */
// Read from the source: importing proxy.ts loads the whole env schema. The
// literal is a JS string, so its `\\.` is a regex `\.` once unescaped.
const literal = /matcher:\s*\[\s*"([^"]+)"/.exec(readFileSync("proxy.ts", "utf8"))?.[1]
if (!literal) throw new Error("proxy.ts matcher not found")
const matcher = new RegExp(`^${literal.replace(/\\\\/g, "\\")}$`)

describe("proxy matcher", () => {
    it("skips static media, fonts and the Sentry tunnel", () => {
        for (const path of ["/monitoring", "/videos/hero.mp4", "/fonts/inter.woff2", "/brand/logo.svg", "/icon.ico", "/_next/static/chunk.js"]) {
            expect(matcher.test(path), path).toBe(false)
        }
    })

    it("still runs on every page and API route, public or protected", () => {
        for (const path of ["/", "/dashboard", "/wallet/add", "/auth/signin", "/api/v1/policies", "/api/health", "/invite/abc", "/robots.txt", "/sitemap.xml", "/llms.txt", "/admin/users"]) {
            expect(matcher.test(path), path).toBe(true)
        }
    })
})
