import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * An existing user who opens an invite link signs in and comes back to accept
 * it (journeys audit 2026-11-25, A18).
 *
 * `/invite/{token}` sent every signed-out visitor of an agent or family invite
 * to SIGNUP. An existing account then got Supabase's raw "User already
 * registered", and the invite was never redeemed. Now an invitee who can
 * already sign in goes to `/auth/signin?callbackUrl=/invite/{token}`; an
 * advisor-created placeholder (no person behind it yet) still signs up with
 * the token, which is their proof of the address (A1).
 */

class Redirect extends Error {
    constructor(public url: string) { super(url) }
}
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Redirect(url) } }))
vi.mock("next/link", () => ({ default: () => null }))
vi.mock("@/app/auth/actions", () => ({ redeemInvite: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: vi.fn(async () => null) }))
const getSupabaseAuthUserByEmail = vi.hoisted(() => vi.fn())
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAuthUserByEmail }))
const db = vi.hoisted(() => ({ inviteFindUnique: vi.fn(), userFindUnique: vi.fn(), queryRaw: vi.fn() }))
vi.mock("@/lib/db", () => ({
    db: {
        invite: { findUnique: (...a: unknown[]) => db.inviteFindUnique(...a) },
        user: { findUnique: (...a: unknown[]) => db.userFindUnique(...a) },
        $queryRaw: (...a: unknown[]) => db.queryRaw(...a),
    },
}))

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { redeemInvite } from "@/app/auth/actions"
import InviteRedeemPage from "@/app/(public)/invite/[token]/page"

const TOKEN = "tok123"
const SIGNIN = `/auth/signin?callbackUrl=${encodeURIComponent(`/invite/${TOKEN}`)}`
// The address as the invite stored it; the signup form normalises it.
const SIGNUP = `/auth/signup?token=${TOKEN}&email=${encodeURIComponent("Maria@Example.gr")}`

async function landing(): Promise<string> {
    try {
        await InviteRedeemPage({ params: Promise.resolve({ token: TOKEN }) })
    } catch (error) {
        if (error instanceof Redirect) return error.url
        throw error
    }
    throw new Error("expected a redirect")
}

beforeEach(() => {
    vi.clearAllMocks()
    db.queryRaw.mockResolvedValue([])
    getSupabaseAuthUserByEmail.mockResolvedValue(null)
})

describe.each([
    ["agent → client", { inviteType: "signup", relationshipType: "agent_client" }],
    ["family", { inviteType: "family", relationshipType: null }],
])("%s invite, signed out", (_label, shape) => {
    beforeEach(() => {
        db.inviteFindUnique.mockResolvedValue({
            ...shape,
            token: TOKEN,
            inviteeEmail: "Maria@Example.gr",
            inviterUserId: "inviter-1",
            consumedAt: null,
            expiresAt: new Date(Date.now() + 86_400_000),
        })
    })

    it("an account someone uses → sign in, then back here to accept", async () => {
        db.userFindUnique.mockResolvedValue({ id: "u1", termsVersionAccepted: "GR-GA-2026.10.22" })
        expect(await landing()).toBe(SIGNIN)
    })

    it("keeps the English invitation language into sign-in and signup", async () => {
        db.userFindUnique.mockResolvedValueOnce({ preferredLanguage: "en" }).mockResolvedValueOnce({ id: "u1", termsVersionAccepted: "accepted" })
        expect(await landing()).toBe(SIGNIN + "&lang=en")
        db.userFindUnique.mockResolvedValueOnce({ preferredLanguage: "en" }).mockResolvedValueOnce(null)
        expect(await landing()).toBe(SIGNUP + "&lang=en")
    })

    it("an auth identity with no other signal → sign in too", async () => {
        db.userFindUnique.mockResolvedValue({ id: "u1", termsVersionAccepted: null })
        getSupabaseAuthUserByEmail.mockResolvedValue({ id: "sb-1" })
        expect(await landing()).toBe(SIGNIN)
    })

    it("an advisor-created placeholder → signup, which mails the claim link (the token is not proof of the inbox)", async () => {
        db.userFindUnique.mockResolvedValue({ id: "u1", termsVersionAccepted: null })
        expect(await landing()).toBe(SIGNUP)
    })

    it("no row at all → signup with the token", async () => {
        db.userFindUnique.mockResolvedValue(null)
        expect(await landing()).toBe(SIGNUP)
        expect(getSupabaseAuthUserByEmail).not.toHaveBeenCalled()
    })
})

describe("return visits to an accepted invitation", () => {
    it.each([
        ["signup", "agent_client", "/agent"],
        ["signup", "client_agent", "/dashboard/agent"],
        ["family", null, "/account/family"],
        ["share", null, "/wallet"],
    ])("returns the recipient to %s %s without another grant", async (inviteType, relationshipType, expected) => {
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValueOnce({ dbUser: { id: "reader" } } as any)
        db.inviteFindUnique.mockResolvedValue({
            inviteType, relationshipType, inviteeUserId: "reader", consumedAt: new Date(), expiresAt: new Date(0),
        })
        expect(await landing()).toBe(expected)
        expect(redeemInvite).not.toHaveBeenCalled()
    })

    it("keeps a used invitation closed to a different account", async () => {
        vi.mocked(getAuthenticatedUserOrNull).mockResolvedValueOnce({ dbUser: { id: "other" } } as any)
        db.inviteFindUnique.mockResolvedValue({ inviteeUserId: "reader", consumedAt: new Date() })
        const result = await InviteRedeemPage({ params: Promise.resolve({ token: TOKEN }) })
        expect(result).toBeTruthy()
        expect(redeemInvite).not.toHaveBeenCalled()
    })
})
