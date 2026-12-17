import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { toast } from "sonner"
import { OfflineProvider, useOffline } from "@/components/providers/OfflineProvider"

vi.mock("sonner", () => ({ toast: { warning: vi.fn(), dismiss: vi.fn() } }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "el" }) }))

function Status() {
    return <span>{String(useOffline().isOnline)}</span>
}

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const probe = vi.fn()
let online = true
function change(value: boolean) {
    online = value
    act(() => { window.dispatchEvent(new Event(value ? "online" : "offline")) })
}

describe("offline notification", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        online = true
        vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online)
        vi.stubGlobal("fetch", probe.mockReset().mockRejectedValue(new TypeError("offline")))
        render(<OfflineProvider><Status /></OfflineProvider>)
    })
    afterEach(() => {
        cleanup()
        vi.restoreAllMocks()
        vi.clearAllMocks()
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it("ignores brief network switches without sending requests", async () => {
        change(false)
        await advance(2000)
        change(true)
        await advance(40000)
        expect(probe).not.toHaveBeenCalled()
        expect(toast.warning).not.toHaveBeenCalled()
    })

    it("ignores a false offline signal when the server responds, even with an error", async () => {
        probe.mockResolvedValue({ status: 503 })
        change(false)
        await advance(4000)
        expect(probe).toHaveBeenCalledWith("/manifest.json", expect.objectContaining({ method: "HEAD", cache: "no-store" }))
        expect(toast.warning).not.toHaveBeenCalled()
        expect(screen.getByText("true")).toBeTruthy()
    })

    it("shows a single confirmed warning and clears it on reconnect", async () => {
        change(false)
        await advance(34000)
        expect(screen.getByText("false")).toBeTruthy()
        expect(toast.warning).toHaveBeenCalledTimes(1)
        change(true)
        expect(toast.dismiss).toHaveBeenCalledWith("offline-toast")
        expect(screen.getByText("true")).toBeTruthy()
    })

    it("recovers without an online event", async () => {
        change(false)
        await advance(4000)
        probe.mockResolvedValue({ status: 200 })
        await advance(30000)
        expect(toast.dismiss).toHaveBeenCalledWith("offline-toast")
        expect(screen.getByText("true")).toBeTruthy()
    })

    it("ignores a late failure after reconnection", async () => {
        const request = Promise.withResolvers<Response>()
        probe.mockReturnValue(request.promise)
        change(false)
        await advance(3100)
        change(true)
        request.reject(new TypeError("stale"))
        await advance(10000)
        expect(toast.warning).not.toHaveBeenCalled()
    })
})
