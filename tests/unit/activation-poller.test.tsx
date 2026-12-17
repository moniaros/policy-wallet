import { act, render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ActivationPoller } from "@/components/monetization/ActivationPoller"

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    router.refresh.mockClear()
})

it("refreshes the checkout itself and stops after a minute", () => {
    vi.useFakeTimers()
    const { unmount } = render(<ActivationPoller />)
    act(() => vi.advanceTimersByTime(5000))
    expect(router.refresh).toHaveBeenCalledOnce()
    act(() => vi.advanceTimersByTime(55000))
    const checks = router.refresh.mock.calls.length
    expect(checks).toBeGreaterThan(1)
    expect(checks).toBeLessThanOrEqual(12)
    act(() => vi.advanceTimersByTime(60000))
    expect(router.refresh).toHaveBeenCalledTimes(checks)
    unmount()
})

it("does not refresh hidden or completed checkouts", () => {
    vi.useFakeTimers()
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)
    const { unmount } = render(<ActivationPoller />)
    act(() => vi.advanceTimersByTime(10000))
    expect(router.refresh).not.toHaveBeenCalled()
    hidden.mockReturnValue(false)
    act(() => vi.advanceTimersByTime(5000))
    expect(router.refresh).toHaveBeenCalledOnce()
    unmount()
    act(() => vi.advanceTimersByTime(60000))
    expect(router.refresh).toHaveBeenCalledOnce()
})
