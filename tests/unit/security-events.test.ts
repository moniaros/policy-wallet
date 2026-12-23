// @vitest-environment node
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { findFirst, create, emit, session } = vi.hoisted(() => ({
    findFirst: vi.fn(), create: vi.fn(), emit: vi.fn(async () => ({})), session: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: { securityEvent: { findFirst, create } } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ success: true }) }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: session }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1", "user-agent": "Browser" }),
    cookies: async () => ({ get: () => undefined, set: () => {} }),
}))

import { recordSignIn } from "@/app/auth/actions"
import { alertPasswordChanged } from "@/lib/auth/password-changed-alert"

const row = { eventType: "login_success", ipAddress: "203.0.113.9", userAgent: "Browser", userId: "u1" }

describe("the owner's security activity", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        findFirst.mockResolvedValue(null)
        session.mockResolvedValue({ dbUser: { id: "u1" } })
    })

    it("a password sign-in is recorded for whoever the session says, with where it came from", async () => {
        await recordSignIn()
        expect(create).toHaveBeenCalledWith({ data: row })
    })

    it("nobody signed in, or the same sign-in reported twice: no row", async () => {
        session.mockResolvedValueOnce(null)
        await recordSignIn()
        findFirst.mockResolvedValueOnce({ id: "e1" })
        await recordSignIn()
        expect(create).not.toHaveBeenCalled()
    })

    it("a new password is recorded on every path that alerts, and a failed write stops nothing", async () => {
        create.mockRejectedValueOnce(new Error("down"))
        await alertPasswordChanged("u1")
        expect(create).toHaveBeenCalledWith({ data: { ...row, eventType: "password_change" } })
        expect(emit).toHaveBeenCalledWith(expect.objectContaining({ event: "password_change", userId: "u1" }))
    })
})

const STARTS_SESSION = /\.(?:signInWithPassword|exchangeCodeForSession|verifyOtp|setSession)\(/
const RECORDS_SESSION = /\b(?:recordSecurityEvent|recordSignIn)\(|securityEvent\.create\(/
const SETS_PASSWORD = /\.updateUserById\([^;]*\bpassword\b|\.updateUser\([^;]*\bpassword\b/
const RECORDS_PASSWORD = /\balertPasswordChanged\(/
const EXEMPT = new Set([
    // Checks a password with a throwaway client; no session outlives the call.
    "lib/auth/verify-current-password.ts",
    // Shuts an earlier holder out with a random password nobody holds, during
    // the owner's own sign-in, which its callers record or refuse.
    "lib/auth/end-earlier-access.ts",
])

const unrecorded = (source: string) => [
    STARTS_SESSION.test(source) && !RECORDS_SESSION.test(source) && "session",
    SETS_PASSWORD.test(source) && !RECORDS_PASSWORD.test(source) && "password",
].filter(Boolean)

describe("no way to start a session or set a password goes unrecorded", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "app", "lib", "components", "contexts", "hooks", "proxy.ts"], { encoding: "utf8" })
        .split("\n").filter((f) => /\.tsx?$/.test(f) && !EXEMPT.has(f))
        .map((file) => ({ file, source: readFileSync(file, "utf8") }))

    it("finds the paths it guards", () => {
        expect(files.filter((f) => STARTS_SESSION.test(f.source)).length).toBeGreaterThanOrEqual(4)
        expect(files.filter((f) => SETS_PASSWORD.test(f.source)).length).toBeGreaterThanOrEqual(2)
    })

    it("each one writes to the owner's activity", () => {
        expect(files.flatMap((f) => unrecorded(f.source).map((what) => `${f.file}: ${what}`))).toEqual([])
    })

    it("is proven against committed probes", () => {
        const probe = (name: string) => unrecorded(readFileSync(`tests/fixtures/guard-probes/${name}.ts.txt`, "utf8"))
        expect(probe("sign-in-unrecorded")).toEqual(["session"])
        expect(probe("password-set-silently")).toEqual(["password"])
    })
})
