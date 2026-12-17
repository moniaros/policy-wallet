import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { takeLandingEmail } from "@/lib/auth/landing-email"
import { GrafiHero } from "@/components/landing/GrafiHero"
import { HomeFaq } from "@/components/landing/HomeFaq"
import { firstLook } from "@/lib/marketing/first-look"
import { buildLandingJsonLd, buildLandingMetadata } from "@/lib/landing/seo"
import { GET } from "@/app/llms.txt/route"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
afterEach(cleanup)

describe.each(["en", "el"] as const)("Marketing first look in %s", locale => {
    const copy = firstLook[locale]
    const path = locale === "en" ? "/en" : ""

    it("keeps the examples, links and signup role in sync", () => {
        function Hero() {
            const [professional, setProfessional] = React.useState(false)
            return <GrafiHero locale={locale} professional={professional} onSelectRole={setProfessional} />
        }
        const { container } = render(<Hero />)
        // jsdom has no modal top layer. The browser check covers focus and Escape.
        const dialog = container.querySelector("dialog")!
        dialog.showModal = () => { dialog.open = true }
        dialog.close = () => { dialog.open = false; fireEvent(dialog, new Event("close")) }
        expect(container.querySelector(".pw-hero-film img")).toBeTruthy()
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
        const select = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "test+home@example.org" } })
        fireEvent.click(screen.getByText(copy.previewOverlap))
        expect(screen.getByRole("dialog").textContent).toContain(copy.shared)
        select(copy.reminder)
        expect(screen.getByText(copy.perk)).toBeTruthy()
        select(copy.close)
        fireEvent.click(screen.getByText(copy.previewOverlap))
        expect(screen.getByRole("dialog").textContent).toContain(copy.shared)
        select(copy.close)
        select(copy.professional)
        fireEvent.click(screen.getByText(copy.previewAgenda))
        expect(screen.getByRole("dialog").textContent).toContain(copy.agenda)
        expect(screen.getByText(copy.agentLink).getAttribute("href")).toBe(path + "/solutions/agents")
        expect(screen.getByText(copy.agentStart).getAttribute("href")).toContain("role=agent")
        select(copy.review)
        expect(screen.getByText(copy.followUp)).toBeTruthy()
        select(copy.close)
        select(copy.personal)
        expect(screen.queryByRole("dialog")).toBeNull()
        fireEvent.submit(screen.getByRole("form"))
        expect(push).toHaveBeenLastCalledWith("/auth/signup/policyholder?source=landing_hero" + (path ? "&lang=en" : ""))
        expect(screen.getByRole("textbox").hasAttribute("name")).toBe(false)
        expect(takeLandingEmail()).toBe("test+home@example.org")
        expect(takeLandingEmail()).toBe("")
    })

    it("publishes the visible answers and locale-specific links for discovery", async () => {
        const { container } = render(<HomeFaq locale={locale} />)
        const schema = JSON.stringify(buildLandingJsonLd(locale))
        const guide = await GET().text()
        for (const id of ["faq-overlap", "faq-premium", "faq-benefits"]) {
            const answer = container.querySelector("#" + id + " p")!.textContent!
            expect(schema).toContain(answer)
            expect(guide).toContain(answer)
            expect(guide).toContain((path || "/") + "#" + id)
        }
        const metadata = buildLandingMetadata(locale)
        expect(metadata.openGraph?.description).toBe(metadata.description)
        expect(guide).toContain(path + "/solutions/agents)")
    })
})
