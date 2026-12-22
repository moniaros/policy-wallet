import { afterEach, describe, expect, it, vi } from "vitest"

import { createApiError } from "@/lib/api-utils"

/** Security scan 2026-12-22: 500s returned String(error) to whoever caused them. */
describe("createApiError keeps a server fault's cause on the server", () => {
    afterEach(() => vi.restoreAllMocks())

    it("logs the cause of a 5xx and does not send it", async () => {
        const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
        const res = createApiError("INTERNAL_ERROR", "Failed to save feedback", 500, "Unique constraint failed on users.email")
        expect(await res.text()).not.toContain("Unique constraint")
        expect(log.mock.calls.join()).toContain("Unique constraint")
    })

    it("still tells the caller what is wrong with their own request", async () => {
        const res = createApiError("VALIDATION_ERROR", "Invalid data", 400, [{ path: ["email"] }])
        expect((await res.json()).error.details).toEqual([{ path: ["email"] }])
    })
})
