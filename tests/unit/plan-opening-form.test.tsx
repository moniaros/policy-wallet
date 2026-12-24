// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: vi.fn() }))
import { PlanOpening } from "@/components/monetization/PlanOpening"

const show = () => {
    render(<PlanOpening language="en" plan="Plus" planId="ph-plus" billing="annual" />)
    fireEvent.click(screen.getByRole("button"))
}
const send = (email: string) => {
    fireEvent.change(screen.getByRole("textbox", { name: /email/i }), { target: { value: email } })
    fireEvent.submit(screen.getByRole("textbox", { name: /email/i }).closest("form")!)
}
afterEach(() => vi.unstubAllGlobals())

describe("the form that asks to be told", () => {
    it("confirms only what the server recorded", async () => {
        const fetcher = vi.fn(async () => Response.json({ data: { recorded: true } }))
        vi.stubGlobal("fetch", fetcher)
        show(); send(" a@example.gr ")
        await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Plus"))
        const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
        expect(JSON.parse(init.body as string)).toEqual({ email: "a@example.gr", locale: "en", plan: "ph-plus", billing: "annual", company: "" })
    })

    it("says so when a sign-in page answers 200 in place of the route", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })))
        show(); send("a@example.gr")
        await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy())
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("catches a broken address before sending it", () => {
        const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher)
        show(); send("a@")
        expect(screen.getByRole("alert")).toBeTruthy()
        expect(fetcher).not.toHaveBeenCalled()
    })
})
