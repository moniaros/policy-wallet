// @vitest-environment jsdom
import { readFileSync } from "node:fs"
import { globSync } from "node:fs"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Security scan 2026-12-22: the page view sent to Google held the whole address
 * bar, so a password-reset link reached the analytics property while it was
 * still good.
 */
vi.mock("@/lib/compliance/consent", () => ({ hasAnalyticsConsent: () => true, readConsentFromDocument: () => null }))

describe("measurement never receives a credential", () => {
    beforeEach(() => vi.resetModules())

    it.each([
        ["/auth/reset-password?token=SECRET&email=a%40b.gr", "/auth/reset-password"],
        ["/invite/SECRET", "/invite/"],
        ["/auth/signup?token=SECRET&email=a%40b.gr", "/auth/signup"],
    ])("%s", async (url, kept) => {
        vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST")
        window.history.pushState({}, "", url)
        const gtag = vi.fn()
        window.gtag = gtag
        const { trackGooglePageView } = await import("@/lib/analytics/google-analytics")
        trackGooglePageView(url)
        const sent = JSON.stringify(gtag.mock.calls)
        expect(sent).toContain(kept)
        expect(sent).not.toMatch(/SECRET|a%40b\.gr/)
        // gtag's own automatic hits read its defaults, so they are set first.
        expect(gtag.mock.calls[0][0]).toBe("set")
    })

    it("nothing mounts a measuring component without the filter", () => {
        const files = globSync("{app,components,lib}/**/*.{ts,tsx}")
        expect(files.length).toBeGreaterThan(500)
        const users = files.filter((f) => /from ["']@vercel\/(?:analytics\/|speed-insights)/.test(readFileSync(f, "utf-8")))
        expect(users).toEqual(["components/analytics/VercelInsights.tsx"])
        expect(readFileSync(users[0], "utf-8").match(/<(?:Analytics|SpeedInsights) beforeSend=\{withoutCredentials\}/g)).toHaveLength(2)
    })
})
