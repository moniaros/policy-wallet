import { beforeEach, describe, expect, it, vi } from "vitest"

/** A stolen session that sets a new password must not do so in silence (review 2026-12-22). */
const { emit, signIn, update } = vi.hoisted(() => ({
    emit: vi.fn(async () => ({})),
    signIn: vi.fn(async () => ({ error: null as unknown })),
    update: vi.fn(async () => ({ error: null as unknown })),
}))
vi.mock("@/lib/notifications/dispatch", () => ({ emit }))
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: signIn } }) }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: { updateUserById: update } } }) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }))
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUserOrNull: async () => ({ dbUser: { id: "u1", email: "maria@example.gr" }, supabaseUser: { id: "sb-1" } }),
}))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ success: true }) }))
vi.mock("@/lib/db", () => ({ db: { securityEvent: { create: async () => ({}) } } }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

import { changePassword } from "@/app/(protected)/account/security-actions"

describe("changing the password in settings", () => {
    beforeEach(() => vi.clearAllMocks())

    it("tells the owner once it has changed", async () => {
        expect(await changePassword("old-password-1", "new-password-1")).toEqual({ success: true })
        expect(emit).toHaveBeenCalledWith(expect.objectContaining({ event: "password_change", userId: "u1" }))
    })

    it("stays quiet when nothing changed, and an alert that fails does not undo the change", async () => {
        signIn.mockResolvedValueOnce({ error: { message: "no" } })
        expect(await changePassword("wrong-password", "new-password-1")).toEqual({ error: "WRONG_PASSWORD" })
        expect(emit).not.toHaveBeenCalled()

        emit.mockRejectedValueOnce(new Error("bus down"))
        expect(await changePassword("old-password-1", "new-password-1")).toEqual({ success: true })
    })
})
