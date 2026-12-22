import { afterEach, expect, it, vi } from "vitest"

/** With the shared store unreachable, a request falls back quickly and is still limited (review 2026-12-22). */
vi.mock("@/lib/env", () => ({ env: { UPSTASH_REDIS_REST_URL: "https://store.invalid", UPSTASH_REDIS_REST_TOKEN: "t" } }))
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))

import { rateLimit } from "@/lib/rate-limit"

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it("asks the unreachable store twice, not six times, then limits locally", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const fetchMock = vi.fn(async () => { throw new TypeError("fetch failed") })
    vi.stubGlobal("fetch", fetchMock)

    expect((await rateLimit("1.2.3.4", 1, 60_000, "test:down")).success).toBe(true)
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2)
    expect((await rateLimit("1.2.3.4", 1, 60_000, "test:down")).success).toBe(false)
})
