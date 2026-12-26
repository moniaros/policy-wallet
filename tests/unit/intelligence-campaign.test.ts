import { beforeEach, afterEach, describe, it, vi, expect } from "vitest"
import { campaignChannel, campaignStep } from "@/lib/intelligence/campaign"
import { permittedSource } from "@/lib/intelligence/campaign-source"
import { track } from "@vercel/analytics"
vi.mock("@vercel/analytics", () => ({ track: vi.fn() }))
function grant(analytics: boolean) {
    document.cookie = "pw_cookie_consent=" + encodeURIComponent(JSON.stringify({ categories: { analytics } })) + "; path=/"
}
const link = (source = "linkedin", medium = "organic_social") =>
    new URLSearchParams({ utm_campaign: "ii_agent_launch", utm_source: source, utm_medium: medium })
describe("Intelligence campaign", () => {
    beforeEach(() => { grant(true); vi.clearAllMocks(); sessionStorage.clear() })
    afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); document.cookie = "pw_cookie_consent=; max-age=0; path=/" })
    it("attributes only valid links, does not persist identifiers and expires after 30 minutes", () => {
        vi.useFakeTimers()
        const p = link()
        p.append("email", "never@example.test")
        expect(campaignChannel(p)).toBe("linkedin")
        expect(JSON.stringify(sessionStorage)).not.toContain("example.test")
        expect(campaignStep("checkout")).toBe("linkedin")
        expect(track).toHaveBeenCalledWith("ii_launch_linkedin_checkout")
        vi.advanceTimersByTime(1800000)
        expect(campaignChannel()).toBeUndefined()
    })
    it("accepts a new verified source and clears malformed campaigns", () => {
        campaignChannel(link())
        expect(campaignChannel(link("brevo", "email"))).toBe("brevo")
        const p = link()
        p.append("utm_source", "brevo")
        expect(campaignChannel(p)).toBeUndefined()
        expect(campaignChannel()).toBeUndefined()
        expect(campaignChannel(link("brevo"))).toBeUndefined()
    })
    it("drops tracking on refusal and revocation without blocking checkout", () => {
        campaignChannel(link())
        grant(false)
        expect(campaignStep("checkout")).toBeUndefined()
        expect(track).not.toHaveBeenCalled()
        grant(true)
        expect(campaignChannel()).toBeUndefined()
    })
    it("validates the submitted label and consent separately on the server", () => {
        expect(permittedSource(["linkedin"], document.cookie)).toBe("linkedin")
        expect(permittedSource(["brevo"], document.cookie)).toBe("brevo")
        expect(permittedSource(["brevo"], null)).toBeUndefined()
        expect(permittedSource(["other"], document.cookie)).toBeUndefined()
        expect(permittedSource(["brevo", "linkedin"], document.cookie)).toBeUndefined()
        grant(false)
        expect(permittedSource(["linkedin"], document.cookie)).toBeUndefined()
    })
})
