import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Signup over an advisor-created ("phantom") account creates NO session
 * without proof of the address (journeys audit 2026-11-25, A1).
 *
 * The shape the product writes: an advisor's "add customer" creates a `User`
 * row with no password, no emailVerified, no lastActiveAt, and NO Supabase
 * auth user (customer.service.ts createCustomer) — then attaches policies to
 * it. `registerUser` used to find that row by email, rewrite its name, roles
 * and language, and sign the visitor in; with Supabase "Confirm email" off,
 * whoever typed the address first owned the customer's wallet.
 *
 * Asserted, on the action itself (it is a public endpoint, so the UI is not
 * the boundary):
 *   - no token / a token for another address / a spent token → no Supabase
 *     sign-up (which, under autoconfirm, IS a session), no password sign-in,
 *     no auth user, no write to the row; a claim link goes to the inbox;
 *   - control: a live invite sent to THIS address still adopts and signs in —
 *     the test can tell the two apart, so its green means something;
 *   - an address someone already uses is a sign-in, said in the reader's
 *     language (A18), never the provider's English;
 *   - the claim completes only through the inbox: verification → a reset
 *     token → a password the person chooses, with their own terms acceptance.
 */

const supabaseMock = vi.hoisted(() => ({
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
}))
vi.mock("@/lib/supabase/server", () => ({
    createClient: async () => ({ auth: { signUp: supabaseMock.signUp, signInWithPassword: supabaseMock.signInWithPassword } }),
}))

const adminMock = vi.hoisted(() => ({
    lookup: vi.fn(),
    createUser: vi.fn(),
    updateUserById: vi.fn(),
}))
vi.mock("@/lib/supabase/admin", () => ({
    lookupSupabaseAuthUserByEmail: (...a: unknown[]) => adminMock.lookup(...a),
    getSupabaseAuthUserByEmail: vi.fn(async () => null),
    createAdminClient: () => ({ auth: { admin: { createUser: adminMock.createUser, updateUserById: adminMock.updateUserById } } }),
}))

const dbMock = vi.hoisted(() => ({
    userFindUnique: vi.fn(),
    userUpdate: vi.fn(),
    userCreate: vi.fn(),
    inviteFindUnique: vi.fn(),
    queryRaw: vi.fn(),
    consentCreateMany: vi.fn(),
    verificationFindFirst: vi.fn(),
    verificationDelete: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
    db: {
        user: {
            findUnique: (...a: unknown[]) => dbMock.userFindUnique(...a),
            update: (...a: unknown[]) => dbMock.userUpdate(...a),
            create: (...a: unknown[]) => dbMock.userCreate(...a),
        },
        invite: { findUnique: (...a: unknown[]) => dbMock.inviteFindUnique(...a) },
        consentAudit: { createMany: (...a: unknown[]) => dbMock.consentCreateMany(...a) },
        agentProfile: { upsert: vi.fn() },
        verificationToken: {
            findFirst: (...a: unknown[]) => dbMock.verificationFindFirst(...a),
            delete: (...a: unknown[]) => dbMock.verificationDelete(...a),
        },
        $queryRaw: (...a: unknown[]) => dbMock.queryRaw(...a),
    },
}))

const tokensMock = vi.hoisted(() => ({
    generateVerificationToken: vi.fn(async (email: string) => ({ identifier: email, token: "verify-token" })),
    generatePasswordResetToken: vi.fn(async () => ({ token: "reset-token" })),
    validatePasswordResetToken: vi.fn(async () => ({ success: true as const })),
    consumePasswordResetToken: vi.fn(async () => ({ success: true as const })),
}))
vi.mock("@/lib/tokens", () => tokensMock)

const sendEmail = vi.hoisted(() => vi.fn(async () => ({ success: true })))
vi.mock("@/lib/email/email-service", () => ({ sendEmail }))
vi.mock("@/lib/email/admin-emails", () => ({ sendAdminSignupNotificationEmail: vi.fn(async () => {}) }))
vi.mock("@/lib/auth/registration-gate", () => ({ signupAllowedFor: vi.fn(async () => true) }))
const applyInviteRedemption = vi.hoisted(() => vi.fn())
vi.mock("@/lib/invites/redeem-invite", () => ({ applyInviteRedemption }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ success: true }) }))
vi.mock("next/headers", () => ({ headers: async () => new Map([["user-agent", "vitest"]]) }))
vi.mock("next/server", () => ({ after: () => {} }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const authHelpers = vi.hoisted(() => ({ getAuthenticatedUserOrNull: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => authHelpers)

import { registerUser, resetPasswordWithToken } from "@/app/auth/actions"
import { verifyEmailToken } from "@/app/auth/verify-email/actions"
import { getSignupCheckpointState } from "@/app/auth/signup/confirmation/actions"

const PHANTOM_EMAIL = "maria@example.gr"

/** The row customer.service createCustomer writes for a customer the advisor typed in. */
const PHANTOM_ROW = {
    id: "phantom-1",
    email: PHANTOM_EMAIL,
    name: "Μαρία Παπαδοπούλου",
    roles: "policyholder",
    emailVerified: null,
    lastActiveAt: null,
    aiProcessingConsentVersion: "agent-attested:v1:agent-9",
}

function signupForm(overrides: Record<string, string> = {}) {
    const form = new FormData()
    const fields: Record<string, string> = {
        email: PHANTOM_EMAIL,
        password: "attacker-chosen-pw",
        confirmPassword: "attacker-chosen-pw",
        name: "",
        role: "policyholder",
        language: "el",
        termsAccepted: "true",
        marketingConsent: "false",
        ...overrides,
    }
    for (const [k, v] of Object.entries(fields)) form.append(k, v)
    return form
}

function expectNoSessionAndNoWrite() {
    expect(supabaseMock.signUp, "Supabase signUp under autoconfirm IS a session").not.toHaveBeenCalled()
    expect(supabaseMock.signInWithPassword).not.toHaveBeenCalled()
    expect(adminMock.createUser, "no auth user — no password the submitter chose can ever open the row").not.toHaveBeenCalled()
    expect(dbMock.userUpdate, "the advisor-created row is not rewritten").not.toHaveBeenCalled()
    expect(dbMock.userCreate).not.toHaveBeenCalled()
    expect(applyInviteRedemption).not.toHaveBeenCalled()
}

beforeEach(() => {
    vi.clearAllMocks()
    dbMock.userFindUnique.mockResolvedValue(PHANTOM_ROW)
    dbMock.queryRaw.mockResolvedValue([]) // password IS NULL — the column is null for every real account too
    dbMock.inviteFindUnique.mockResolvedValue(null)
    adminMock.lookup.mockResolvedValue({ status: "absent" })
    supabaseMock.signUp.mockResolvedValue({ data: { user: { id: "sb-new" } }, error: null })
    supabaseMock.signInWithPassword.mockResolvedValue({ error: null })
    dbMock.userUpdate.mockResolvedValue({ id: PHANTOM_ROW.id })
    dbMock.verificationDelete.mockResolvedValue({})
})

describe("guard: signup over a phantom without token or verification creates no session", () => {
    it("no token → nothing is created, the inbox gets a claim link", async () => {
        const result = await registerUser(signupForm())

        expect(result).toEqual({ success: true, verificationPending: true })
        expect(result).not.toHaveProperty("redirect")
        expectNoSessionAndNoWrite()
        expect(sendEmail).toHaveBeenCalledTimes(1)
        const mail = (sendEmail.mock.calls as unknown as Array<[{ to: string; html: string; subject: string }]>)[0][0]
        expect(mail.to).toBe(PHANTOM_EMAIL)
        expect(mail.html).toContain("/auth/verify-email?token=verify-token")
        // Says that ignoring it is safe — the reader may not be the submitter.
        expect(mail.html).toMatch(/αγνοήστε/)
    })

    it("a live invite sent to ANOTHER address proves nothing about this one", async () => {
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: "someone-else@example.gr", consumedAt: null, expiresAt: new Date(Date.now() + 86_400_000) })
        const result = await registerUser(signupForm({ token: "tok-other" }))
        expect(result).toEqual({ success: true, verificationPending: true })
        expectNoSessionAndNoWrite()
    })

    it("a spent or expired invite for this address proves nothing either", async () => {
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: PHANTOM_EMAIL, consumedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) })
        expect(await registerUser(signupForm({ token: "tok-spent" }))).toEqual({ success: true, verificationPending: true })
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: PHANTOM_EMAIL, consumedAt: null, expiresAt: new Date(Date.now() - 1000) })
        expect(await registerUser(signupForm({ token: "tok-expired" }))).toEqual({ success: true, verificationPending: true })
        expectNoSessionAndNoWrite()
    })

    it("control: a live invite sent to THIS address adopts the row and signs in", async () => {
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: "Maria@Example.gr", consumedAt: null, expiresAt: new Date(Date.now() + 86_400_000) })
        const result = await registerUser(signupForm({ token: "tok-good" }))

        expect(result).toMatchObject({ success: true })
        expect(result).toHaveProperty("redirect")
        expect(supabaseMock.signUp).toHaveBeenCalledTimes(1)
        expect(supabaseMock.signInWithPassword).toHaveBeenCalledTimes(1)
        expect(applyInviteRedemption).toHaveBeenCalledWith("tok-good", PHANTOM_ROW.id)
        // Agent-attested consent is cleared on activation — the person decides.
        expect(dbMock.userUpdate.mock.calls[0][0]).toMatchObject({ data: { aiProcessingConsentVersion: null } })
    })

    it("a brand-new address is unaffected: signs up and in as before", async () => {
        dbMock.userFindUnique.mockResolvedValue(null)
        dbMock.userCreate.mockResolvedValue({ id: "new-1" })
        const result = await registerUser(signupForm({ email: "new@example.gr" }))
        expect(result).toHaveProperty("redirect")
        expect(supabaseMock.signUp).toHaveBeenCalledTimes(1)
        expect(adminMock.lookup).not.toHaveBeenCalled()
    })
})

describe("an address someone already uses is a sign-in, in the reader's language (A18)", () => {
    it("an auth identity exists → ACCOUNT_EXISTS, no sign-up attempted", async () => {
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-1" } })
        const greek = await registerUser(signupForm())
        expect(greek).toMatchObject({ success: false, code: "ACCOUNT_EXISTS" })
        expect((greek as { error: string }).error).toMatch(/Υπάρχει ήδη λογαριασμός/)
        const english = await registerUser(signupForm({ language: "en" }))
        expect((english as { error: string }).error).toMatch(/^An account with this email already exists/)
        expect(supabaseMock.signUp).not.toHaveBeenCalled()
    })

    it("a row someone has used (lastActiveAt) → ACCOUNT_EXISTS even with no auth lookup available", async () => {
        adminMock.lookup.mockResolvedValue({ status: "unavailable" })
        dbMock.userFindUnique.mockResolvedValue({ ...PHANTOM_ROW, lastActiveAt: new Date() })
        expect(await registerUser(signupForm())).toMatchObject({ success: false, code: "ACCOUNT_EXISTS" })
        expect(supabaseMock.signUp).not.toHaveBeenCalled()
    })

    it("Supabase's own refusal is never returned raw", async () => {
        dbMock.userFindUnique.mockResolvedValue(null)
        supabaseMock.signUp.mockResolvedValue({ data: { user: null }, error: { message: "User already registered", code: "user_already_exists", status: 422 } })
        const result = await registerUser(signupForm({ email: "x@example.gr" }))
        expect(result).toMatchObject({ success: false, code: "ACCOUNT_EXISTS" })
        expect(JSON.stringify(result)).not.toContain("User already registered")

        supabaseMock.signUp.mockResolvedValue({ data: { user: null }, error: { message: "AuthRetryableFetchError: db.abcdefgh.supabase.co", status: 500 } })
        const generic = await registerUser(signupForm({ email: "y@example.gr" }))
        expect(JSON.stringify(generic)).not.toContain("supabase.co")
        expect(generic).toMatchObject({ success: false, code: "SIGNUP_FAILED" })
    })
})

describe("the claim completes only through the inbox", () => {
    it("following the verification link verifies the row and leads to choosing a password", async () => {
        dbMock.verificationFindFirst.mockResolvedValue({ identifier: PHANTOM_EMAIL, token: "verify-token", expires: new Date(Date.now() + 60_000) })
        const result = await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")

        expect(result).toMatchObject({ success: true })
        expect((result as { setPasswordPath?: string }).setPasswordPath).toBe(
            `/auth/reset-password?token=reset-token&email=${encodeURIComponent(PHANTOM_EMAIL)}&claim=1`
        )
        expect(dbMock.userUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { emailVerified: expect.any(Date) } }))
        // No auth user is minted by verification alone — no password exists yet.
        expect(adminMock.createUser).not.toHaveBeenCalled()
    })

    it("for an existing auth user the link only confirms the address (paginated lookup, A11)", async () => {
        dbMock.verificationFindFirst.mockResolvedValue({ identifier: PHANTOM_EMAIL, token: "verify-token", expires: new Date(Date.now() + 60_000) })
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-77" } })
        const result = await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")
        expect(result).toEqual({ success: true })
        expect(adminMock.updateUserById).toHaveBeenCalledWith("sb-77", { email_confirm: true })
    })

    it("the password step refuses to complete the account without the person's own terms acceptance", async () => {
        const result = await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw", language: "el" })
        expect(result).toMatchObject({ success: false, code: "TERMS_REQUIRED" })
        expect(adminMock.createUser).not.toHaveBeenCalled()
        expect(tokensMock.consumePasswordResetToken).not.toHaveBeenCalled()
    })

    it("with it, the auth user is created confirmed, with the password chosen HERE, and the consent is recorded", async () => {
        adminMock.createUser.mockResolvedValue({ data: { user: { id: "sb-claimed" } }, error: null })
        const result = await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw", language: "el", termsAccepted: true })

        expect(result).toEqual({ success: true, claimed: true })
        expect(adminMock.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: PHANTOM_EMAIL, password: "owner-chosen-pw", email_confirm: true }))
        const update = dbMock.userUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
        expect(update.data.aiProcessingConsentVersion).toBeNull()
        expect(update.data.emailVerified).toBeInstanceOf(Date)
        expect(dbMock.consentCreateMany).toHaveBeenCalledWith({
            data: expect.arrayContaining([expect.objectContaining({ userId: PHANTOM_ROW.id, source: "signup_claim", consentType: "terms" })]),
        })
        expect(tokensMock.consumePasswordResetToken).toHaveBeenCalledWith(PHANTOM_EMAIL, "reset-token")
    })

    it("an ordinary reset of an existing account sets the password, paginated lookup and all (A11)", async () => {
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-5" } })
        adminMock.updateUserById.mockResolvedValue({ error: null })
        expect(await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "new-password-1" })).toEqual({ success: true })
        expect(adminMock.updateUserById).toHaveBeenCalledWith("sb-5", { password: "new-password-1" })
        expect(adminMock.createUser).not.toHaveBeenCalled()
    })
})

describe("the confirmation page asks for verification on OUR record, not Supabase's autoconfirm", () => {
    it("email_confirmed_at stamped by autoconfirm does not count as verified", async () => {
        authHelpers.getAuthenticatedUserOrNull.mockResolvedValue({
            supabaseUser: { email: "new@example.gr", email_confirmed_at: "2026-11-25T08:00:00Z" },
            dbUser: { email: "new@example.gr", emailVerified: null },
        })
        expect(await getSignupCheckpointState()).toMatchObject({ verified: false, needsEmailVerification: true })

        authHelpers.getAuthenticatedUserOrNull.mockResolvedValue({
            supabaseUser: { email: "new@example.gr", email_confirmed_at: null },
            dbUser: { email: "new@example.gr", emailVerified: new Date() },
        })
        expect(await getSignupCheckpointState()).toMatchObject({ verified: true, needsEmailVerification: false })
    })
})
