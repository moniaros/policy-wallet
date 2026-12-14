import { expect, it, vi } from "vitest"
import { GET } from "@/app/api/health/route"
import { db } from "@/lib/db"

vi.mock("@/lib/db", () => ({ db: { $queryRaw: vi.fn() } }))

it("keeps database diagnostics out of the public health response", async () => {
    vi.mocked(db.$queryRaw).mockRejectedValueOnce(new Error("FATAL: (ENOTFOUND) tenant/user postgres.example not found"))
    const response = await GET()
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain("postgres.example")
})
