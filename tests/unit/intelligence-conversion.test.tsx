import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { IntelligenceLink } from "@/components/intelligence/IntelligenceLink"
import { OfferActions, PurchaseForm } from "@/components/intelligence/BillingControls"

const track = vi.hoisted(() => vi.fn())
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: track }))
vi.mock("@/app/(protected)/market-desk/actions", () => ({ beginSubscription: vi.fn(async () => {}) }))

afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    track.mockClear()
})

describe("Agent subscription entry", () => {
    it.each(["el", "en"] as const)("separates new and returning buyers in %s", language => {
        const { rerender } = render(<IntelligenceLink language={language} source="public_pricing" />)
        const links = screen.getAllByRole("link")
        expect(links[0].getAttribute("href")).toBe({ el: "/intelligence", en: "/en/intelligence" }[language])
        expect(links[1].getAttribute("href")).toContain("callbackUrl=%2Fmarket-desk")
        expect(screen.getByText(/49/)).toBeTruthy()
        rerender(<IntelligenceLink language={language} source="agent_pricing" />)
        expect(screen.getByRole("link").getAttribute("href")).toBe("/market-desk")
        rerender(<OfferActions language={language} salesOpen placement="bottom" />)
        expect(screen.getAllByRole("link")[0].getAttribute("href")).toContain("role=agent&source=intelligence")
        rerender(<OfferActions language={language} salesOpen={false} placement="top" />)
        expect(screen.getByRole("link").getAttribute("href")).toContain("as=agent")
    })

    it("does not count the hidden agent panel and counts each impression once", () => {
        let signal!: (entries: Partial<IntersectionObserverEntry>[]) => void
        vi.stubGlobal("IntersectionObserver", class {
            constructor(cb: typeof signal) { signal = cb }
            observe() {}
            disconnect() {}
        })
        render(<IntelligenceLink language="el" source="public_pricing" />)
        signal([{ isIntersecting: false, intersectionRatio: 0 }])
        expect(track).not.toHaveBeenCalled()
        for (const fraction of [0.6, 1]) signal([{ isIntersecting: true, intersectionRatio: fraction }])
        expect(track).toHaveBeenCalledTimes(1)
        expect(track).toHaveBeenCalledWith("upgrade_trigger_viewed", expect.objectContaining({ plan: "intelligence" }))
    })

    it("requires a fresh declaration on resume and does not infer a payment from a click", () => {
        render(<PurchaseForm language="en" resume />)
        const control = screen.getByRole("checkbox") as HTMLInputElement
        expect(control.checked).toBe(false)
        expect(control.required).toBe(true)
        const submit = screen.getByRole("button", { name: /Resume payment/ })
        fireEvent.click(submit)
        expect(track).not.toHaveBeenCalled()
        fireEvent.click(control)
        fireEvent.submit(control.form!)
        expect(track).toHaveBeenCalledTimes(1)
        expect(track).toHaveBeenCalledWith("upgrade_started", { tier: "intelligence", source: "market_desk" })
    })

    it("gives Intelligence its own monthly offer above both agency plan pickers", () => {
        for (const path of ["app/(public)/pricing/PricingPageClient.tsx", "app/(protected)/agent/pricing/AgentPricingClient.tsx"]) {
            const page = readFileSync(path, "utf8")
            expect(page.match(/<IntelligenceLink /g)).toHaveLength(1)
            expect(page.indexOf("<IntelligenceLink ")).toBeLessThan(page.indexOf("<PlanFinder "))
            if (path.includes("(public)")) expect(page).toContain('aud === "agent" && <IntelligenceLink')
        }
    })
})
