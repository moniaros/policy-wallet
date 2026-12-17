import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sendEmail } from "@/lib/email/email-service"
import { localInboxUrl } from "@/lib/email/local-inbox"
import { withStubbedOutboundTransport } from "@/lib/outbound/dispatch-guard"

describe("opt-in local mail capture", () => {
    const message = { to: "wallet@example.com", subject: "Verification", html: "<b>Test</b>" }
    const fetchMock = vi.fn()

    beforeEach(() => {
        vi.stubEnv("VERCEL", undefined)
        vi.stubEnv("NEXTAUTH_URL", "http://localhost:3172")
        vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1:26322/test")
        vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:26321")
        vi.stubEnv("LOCAL_MAILPIT_PORT", "3174")
        vi.stubEnv("BREVO_API_KEY", "unused")
        vi.stubGlobal("fetch", fetchMock.mockReset())
    })

    afterEach(() => {
        vi.unstubAllEnvs()
        vi.unstubAllGlobals()
    })

    it("delivers only to the loopback inbox with redirects disabled and without credentials", async () => {
        fetchMock.mockResolvedValue({ ok: true })
        expect(await withStubbedOutboundTransport(() => sendEmail(message))).toMatchObject({ success: true })
        expect(fetchMock).toHaveBeenCalledExactlyOnceWith("http://127.0.0.1:3174/api/v1/send", expect.objectContaining({
            redirect: "error", headers: { "Content-Type": "application/json" },
        }))
    })

    it("never falls through to the real provider when local capture is down", async () => {
        fetchMock.mockRejectedValue(new Error("offline"))
        expect(await withStubbedOutboundTransport(() => sendEmail(message))).toMatchObject({ success: false })
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it.each(["NEXTAUTH_URL", "NEXT_PUBLIC_SUPABASE_URL", "DATABASE_URL", "LOCAL_MAILPIT_PORT"])("rejects a nonlocal %s", async key => {
        vi.stubEnv(key, "https://localhost.example.com")
        expect(localInboxUrl()).toBeNull()
        expect(await withStubbedOutboundTransport(() => sendEmail(message))).toMatchObject({ success: false })
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("does not advertise a test inbox while development delivery is disabled", () => {
        vi.stubEnv("NODE_ENV", "development")
        expect(localInboxUrl()).toBeNull()
    })

    it("does not advertise a local inbox on deployed sites", () => {
        vi.stubEnv("VERCEL", "1")
        expect(localInboxUrl()).toBeNull()
    })
})
