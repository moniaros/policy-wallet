import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useParams: () => ({ slug: "upload-policy" }) }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { el } = await import("@/lib/i18n/translations/el")
    return { useLanguage: () => ({ language: "el", t: el }) }
})
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))

// framer-motion's whileInView needs it; jsdom has none.
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })

import { decideRoleRedirect } from "@/proxy"
import { HelpClient } from "@/app/(protected)/help/HelpClient"
import { ArticleClient } from "@/app/(protected)/help/article/[slug]/ArticleClient"
import type { HelpAudience } from "@/lib/help-audience"

/**
 * Help is one page for every role. Its shortcuts were the customer's (/wallet,
 * /protection, /agent) whoever was reading, and the proxy sent an advisor home
 * from each. Every destination the page renders — links, and the buttons that
 * push a route — must be one the reader's role may open.
 */
function destinations(ui: React.ReactElement): string[] {
    push.mockClear()
    const { container, unmount } = render(ui)
    const hrefs = [...container.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")!)
    for (const button of screen.queryAllByRole("button")) {
        if (button.getAttribute("aria-pressed") === null) fireEvent.click(button)
    }
    unmount()
    return [...new Set([...hrefs, ...push.mock.calls.map(([href]) => href as string)])]
}

describe("help links by audience", () => {
    it.each(["policyholder", "agent"] as HelpAudience[])("every help destination is open to the %s reading it", (audience) => {
        window.print = vi.fn()
        const found = [
            ...destinations(<HelpClient guideSummaries={[]} audience={audience} />),
            ...destinations(<ArticleClient audience={audience} />),
        ]
        expect(found.length).toBeGreaterThan(5)
        expect(found).toContain(audience === "agent" ? "/customers" : "/wallet")
        expect(found.filter((href) => decideRoleRedirect(href.split(/[?#]/)[0], audience) !== null)).toEqual([])
    })

    it("the check can fail: the customer's page read by an advisor is flagged", () => {
        const found = destinations(<HelpClient guideSummaries={[]} audience="policyholder" />)
        expect(found.filter((href) => decideRoleRedirect(href, "agent") !== null).sort()).toEqual(["/agent", "/protection", "/wallet"])
    })
})
