// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SavedForOffline } from "@/components/incident/SavedForOffline"
import { getTranslations } from "@/lib/i18n"

vi.mock("@/lib/wallet/offline-cache", () => ({ OFFLINE_CARD_URL: "/card", saveOfflineCard: vi.fn(async () => undefined) }))

const copy = getTranslations("el").incident
let worker: EventTarget
let saved: unknown

beforeEach(() => {
    worker = new EventTarget()
    Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true })
    vi.stubGlobal("caches", { match: async () => (saved === undefined ? undefined : { json: async () => saved }) })
})
afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
})

const announce = (type: string) => act(async () => void worker.dispatchEvent(new MessageEvent("message", { data: { type } })))

describe("the promise that numbers open without a connection", () => {
    it("is made only for the policies the saved copy holds", async () => {
        saved = { data: { rows: [{ id: "mine" }] } }
        render(<SavedForOffline policyIds={["mine"]} copy={copy} />)
        expect(screen.getByRole("status").textContent).toBe("")
        await announce("OFFLINE_CARD_SAVED")
        await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.savedOffline))
        await announce("OFFLINE_CARD_CLEARED")
        expect(screen.getByRole("status").textContent).toBe("")
    })

    it("says so when a partner's policy, or one without a number, is not in it", async () => {
        saved = { data: { rows: [{ id: "mine" }] } }
        render(<SavedForOffline policyIds={["mine", "partner"]} copy={copy} />)
        await announce("OFFLINE_CARD_SAVED")
        await waitFor(() => expect(screen.getByRole("status").textContent).toBe(`${copy.savedBasics} ${copy.savedPartly}`))
    })

    it("speaks only of the public numbers when there is no policy, and says nothing it cannot read back", async () => {
        saved = { data: { rows: [] } }
        const { unmount } = render(<SavedForOffline policyIds={[]} copy={copy} />)
        await announce("OFFLINE_CARD_SAVED")
        await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.savedBasics))
        unmount()
        saved = undefined
        render(<SavedForOffline policyIds={["mine"]} copy={copy} />)
        await announce("OFFLINE_CARD_SAVED")
        await act(async () => undefined)
        expect(screen.getByRole("status").textContent).toBe("")
    })
})
