// @vitest-environment jsdom
/**
 * GA4 review 2026-12-23: a `source` event parameter overwrote the visit's real
 * traffic source, and nothing said what kind of page an event came from.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { pageContextFor } from "@/lib/analytics/page-context"
import { signupClickFrom } from "@/lib/analytics/signup-click"

vi.mock("@/lib/compliance/consent", () => ({ hasAnalyticsConsent: () => true, readConsentFromDocument: () => null }))

describe("pageContextFor", () => {
    it.each([
        ["/", { page_type: "home", page_language: "el" }],
        ["/en", { page_type: "home", page_language: "en" }],
        ["/product", { page_type: "product_index", page_language: "el" }],
        ["/en/product/motor", { page_type: "product", page_language: "en", insurance_branch: "motor" }],
        ["/guides/a-guide", { page_type: "guide", page_language: "el", content_slug: "a-guide" }],
        ["/en/lexiko/apallagi", { page_type: "glossary", page_language: "en", content_slug: "apallagi" }],
        ["/solutions/agents", { page_type: "for_agents", page_language: "el" }],
    ])("%s", (path, expected) => expect(pageContextFor(path)).toEqual(expected))

    it("never repeats an id or token from a private path", () => {
        for (const path of ["/wallet/POLICY-ID", "/customers/CUSTOMER-ID", "/invite/TOKEN", "/constructor/x"]) {
            expect(pageContextFor(path), path).toEqual({ page_type: "app" })
        }
        expect(pageContextFor("/auth/reset-password")).toEqual({ page_type: "auth" })
    })
})

describe("what reaches gtag", () => {
    beforeEach(() => vi.resetModules())

    it("never carries a parameter GA reads as the traffic source", async () => {
        vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST")
        window.history.pushState({}, "", "/product/motor")
        const gtag = vi.fn()
        window.gtag = gtag
        const { trackGoogleEvent } = await import("@/lib/analytics/google-analytics")
        trackGoogleEvent("signup_completed", { source: "landing_hero", medium: "m", campaign: "c", term: "t", content: "x", role: "agent" })
        const sent = gtag.mock.calls[0][2]
        expect(sent).toMatchObject({ entry_point: "landing_hero", role: "agent", page_type: "product", insurance_branch: "motor" })
        for (const reserved of ["source", "medium", "campaign", "term", "content"]) expect(sent).not.toHaveProperty(reserved)
    })
})

describe("roundTripReferrer", () => {
    it("ignores the trip back from sign-in or payment, and nothing else", async () => {
        const { roundTripReferrer } = await import("@/lib/analytics/google-analytics")
        for (const url of ["https://accounts.google.com/", "https://checkout.stripe.com/c/pay"]) {
            expect(roundTripReferrer(url), url).toEqual({ ignore_referrer: "true" })
        }
        for (const url of ["", "https://www.google.com/", "https://chatgpt.com/", "https://accounts.google.com.example/"]) {
            expect(roundTripReferrer(url), url).toEqual({})
        }
    })
})

describe("signupClickFrom", () => {
    const click = (html: string, path: string) => {
        document.body.innerHTML = html
        return signupClickFrom(document.querySelector("[data-t]"), path)
    }
    it("reports where the link sat on a public page", () => {
        expect(click(`<main><a href="/auth/signup?lang=en"><b data-t>x</b></a></main>`, "/en")).toEqual({ cta_location: "body" })
        expect(click(`<header><nav><a data-t href="/auth/signup">x</a></nav></header>`, "/")).toEqual({ cta_location: "header" })
        expect(click(`<aside><a data-t href="/auth/signup">x</a></aside>`, "/guides/x")).toEqual({ cta_location: "aside" })
    })
    it("ignores other links and signed-in or sign-in pages", () => {
        expect(click(`<a data-t href="/pricing">x</a>`, "/")).toBeNull()
        expect(click(`<a data-t href="/auth/signup">x</a>`, "/auth/signin")).toBeNull()
        expect(click(`<a data-t href="/auth/signup">x</a>`, "/dashboard")).toBeNull()
    })
})
