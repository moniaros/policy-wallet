import { createHash } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Security scan 2026-12-22, the account takeover. Reset codes live in the same
 * table as sign-up links, under `password_reset_otp:<address>`. The public
 * verify-email action looked up whatever identifier its caller named, so a
 * stranger could test all 10^6 codes there, unlimited and uncounted, and read
 * the hit off the wording of the refusal.
 */
type Row = { identifier: string; token: string; expires: Date }
const m = vi.hoisted(() => ({ rows: [] as { identifier: string; token: string; expires: Date }[], findUser: vi.fn(), after: [] as (() => Promise<void>)[], mail: vi.fn() }))

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => Promise<void>) => { m.after.push(work) } }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/email/email-service", () => ({ sendEmail: m.mail }))
vi.mock("@/lib/auth/claim-email", () => ({ sendClaimLink: vi.fn() }))
vi.mock("@/lib/auth/password-reset", () => ({ existingIdentityFor: vi.fn(), passwordFitsAuthProvider: () => true, resetClaimedAccountPassword: vi.fn(), RESET_ROW_SELECT: {} }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), lookupSupabaseAuthUserByEmail: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn(async () => null) }))
vi.mock("@/lib/auth/email-change", () => ({ applyEmailChange: vi.fn() }))
vi.mock("@/lib/db", () => ({
    db: {
        user: { findUnique: m.findUser },
        verificationToken: {
            create: vi.fn(async ({ data }: { data: Row }) => { m.rows.push(data); return data }),
            deleteMany: vi.fn(async () => ({ count: 0 })),
            findFirst: vi.fn(async ({ where }: { where: { identifier: string; token: string } }) =>
                m.rows.find((r) => r.identifier === where.identifier && r.token === where.token) ?? null),
        },
    },
}))

import { POST } from "@/app/api/auth/reset-password/route"
import { verifyEmailToken } from "@/app/auth/verify-email/actions"
import { emailTokenIdentifiers } from "@/lib/tokens"

const VICTIM = "victim@example.gr"

async function mailedCode(): Promise<string> {
    await POST(new Request("http://localhost/api/auth/reset-password", {
        method: "POST", body: JSON.stringify({ action: "request_otp", email: VICTIM }),
    }))
    await Promise.all(m.after.splice(0).map((work) => work()))
    return /\b\d{6}\b/.exec(m.mail.mock.calls.at(-1)![0].text)![0]
}

beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("AUTH_SECRET", "a-test-secret")
    m.rows.length = 0
    m.mail.mockResolvedValue({ success: true })
    m.findUser.mockImplementation(async ({ where }: { where: { email: string } }) =>
        where.email === VICTIM ? { id: "v1", email: VICTIM, termsVersionAccepted: "1" } : null)
})

describe("a reset code can only be tried where tries are counted", () => {
    it("the verify-email action answers a right guess and a wrong one alike", async () => {
        const code = await mailedCode()
        const [{ identifier, token }] = m.rows
        const right = await verifyEmailToken(token, identifier)
        const wrong = await verifyEmailToken("0".repeat(64), identifier)
        expect(code).toHaveLength(6)
        expect(right).toEqual(wrong)
    })

    it("the stored code cannot be computed from the address and the digits", async () => {
        const code = await mailedCode()
        const [{ identifier, token }] = m.rows
        expect(token).not.toBe(createHash("sha256").update(`${identifier}:${code}`).digest("hex"))
    })

    it("names an unknown account no differently from a bad link", async () => {
        m.rows.push({ identifier: "gone@example.gr", token: "t", expires: new Date(Date.now() + 60_000) })
        expect(await verifyEmailToken("t", "gone@example.gr")).toEqual(await verifyEmailToken("nope", "gone@example.gr"))
    })

    it("every other kind of entry carries the marker the action refuses", () => {
        const [address, ...others] = emailTokenIdentifiers(VICTIM)
        expect(address).not.toContain(":")
        expect(others.length).toBeGreaterThan(0)
        for (const identifier of others) expect(identifier).toContain(":")
    })
})
