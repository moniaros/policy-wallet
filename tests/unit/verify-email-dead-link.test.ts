/** A confirmation link opened twice, or after its hour (app/auth/verify-email/actions.ts). */
import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ session: vi.fn(), find: vi.fn(), del: vi.fn(async () => ({})), update: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: m.session }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), lookupSupabaseAuthUserByEmail: vi.fn() }))
vi.mock("@/lib/auth/email-change", () => ({ applyEmailChange: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: vi.fn(), update: m.update }, verificationToken: { findFirst: m.find, delete: m.del } } }))

import { verifyEmailToken } from "@/app/auth/verify-email/actions"

const EMAIL = "holder@example.gr"
const signedIn = (email: string, emailVerified: Date | null) => m.session.mockResolvedValue({ dbUser: { id: "u1", email, emailVerified } })

beforeEach(() => {
    vi.clearAllMocks()
    m.find.mockResolvedValue(null)
    m.session.mockResolvedValue(null)
})

describe("a dead confirmation link", () => {
    it("is a success for the account that already used it", async () => {
        signedIn(EMAIL, new Date())
        expect(await verifyEmailToken("used", EMAIL)).toEqual({ success: true })
        expect(m.update).not.toHaveBeenCalled()
    })

    it("offers a new one to the account that still needs it, used or expired", async () => {
        signedIn(EMAIL, null)
        expect(await verifyEmailToken("used", EMAIL)).toMatchObject({ success: false, canResend: true })
        m.find.mockResolvedValue({ identifier: EMAIL, token: "old", expires: new Date(0) })
        expect(await verifyEmailToken("old", EMAIL)).toMatchObject({ success: false, canResend: true })
    })

    it("tells a stranger nothing about the address: a sign-in that comes back, without the token", async () => {
        const result = await verifyEmailToken("secret-token", EMAIL, "en")
        expect(result).toMatchObject({ success: false, deadLink: true })
        expect(result).not.toHaveProperty("canResend")
        const url = new URL((result as { signInPath: string }).signInPath, "https://x.test")
        expect(url.pathname).toBe("/auth/signin")
        expect(url.searchParams.get("callbackUrl")).toBe("/auth/verify-email?token=used&email=holder%40example.gr&lang=en")
        expect(url.href).not.toContain("secret-token")
    })

    it("gives another account the plain refusal", async () => {
        signedIn("other@example.gr", new Date())
        const result = await verifyEmailToken("used", EMAIL)
        expect(result.success).toBe(false)
        expect(result).not.toHaveProperty("canResend")
    })
})
