// @vitest-environment node
import { readFileSync } from "node:fs"
import { expect, it, vi } from "vitest"

vi.mock("@sentry/nextjs", () => ({ withSentryConfig: (config: unknown) => config }))

it.each([
    ["https://example.supabase.co", " https://example.supabase.co/storage/v1/object/sign/"],
    ["http://127.0.0.1:26321/", " http://127.0.0.1:26321/storage/v1/object/sign/"],
    ["", ""],
])("allows the configured signed document preview destination for %s", async (url, source) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url)
    try {
        vi.resetModules()
        const config = (await import("../../next.config")).default
        const headers = (await config.headers!()).flatMap(route => route.headers)
        const csp = headers.find(header => header.key === "Content-Security-Policy")!.value
        expect(csp.split(";").map(rule => rule.trim()).find(rule => rule.startsWith("frame-src ")))
            .toBe("frame-src 'self' https://checkout.stripe.com" + source)
        expect(headers.find(header => header.key === "X-Frame-Options")!.value).toBe("DENY")
    } finally {
        vi.unstubAllEnvs()
    }
})

it("a production page may not evaluate strings, load plugins, move its base or be framed", async () => {
    const policyIn = async (env: string) => {
        vi.stubEnv("NODE_ENV", env)
        vi.resetModules()
        const config = (await import("../../next.config")).default
        const headers = (await config.headers!()).flatMap(route => route.headers)
        return headers.find(header => header.key === "Content-Security-Policy")!.value
    }
    try {
        const production = await policyIn("production")
        expect(production).not.toContain("unsafe-eval")
        for (const rule of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"]) expect(production).toContain(rule)
        // `next dev` cannot render an error without it.
        expect(await policyIn("development")).toContain("'unsafe-eval'")
    } finally {
        vi.unstubAllEnvs()
    }
})

it("Zod reads the setting instrumentation-client.ts leaves for it, and does not try to evaluate", async () => {
    const setting = /\.__zod_globalConfig = (\{[^}]+\})/.exec(readFileSync("instrumentation-client.ts", "utf8"))
    expect(setting?.[1]).toBe("{ jitless: true }")
    const page = globalThis as { __zod_globalConfig?: object }
    const before = page.__zod_globalConfig
    vi.resetModules()
    page.__zod_globalConfig = { jitless: true }
    try {
        const { z } = await import("zod")
        expect(z.config().jitless).toBe(true)
        expect((await import("zod/v4/core")).util.allowsEval.value).toBe(false)
    } finally {
        page.__zod_globalConfig = before
        vi.resetModules()
    }
})
