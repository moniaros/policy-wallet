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
 *   - a live invite sent to THIS address proves nothing either: the app hands
 *     invite links to whoever CREATES the invite (security review 2026-11-25,
 *     C2 — this file asserted the opposite as its "control" until then);
 *   - a row is a person's account once CLAIMED (terms recorded on one of the
 *     app's own paths), whatever Supabase holds for the address (C1);
 *   - an address someone already uses is a sign-in, said in the reader's
 *     language (A18), never the provider's English;
 *   - the claim completes only through the inbox: verification → a reset
 *     token → a password the person chooses, with their own terms acceptance.
 */

vi.mock("@/lib/stripe", () => ({ stripe: {} }))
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
    deleteUser: vi.fn(),
}))
vi.mock("@/lib/supabase/admin", () => ({
    lookupSupabaseAuthUserByEmail: (...a: unknown[]) => adminMock.lookup(...a),
    getSupabaseAuthUserByEmail: vi.fn(async () => null),
    createAdminClient: () => ({ auth: { admin: { createUser: adminMock.createUser, updateUserById: adminMock.updateUserById, deleteUser: adminMock.deleteUser } } }),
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
    verificationDeleteMany: vi.fn(async (_query: unknown) => ({ count: 1 })),
    passkeysDeleteMany: vi.fn(async (_query: unknown) => ({ count: 0 })),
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
            deleteMany: dbMock.verificationDeleteMany,
        },
        passkeyCredential: { deleteMany: dbMock.passkeysDeleteMany },
        webAuthnChallenge: { deleteMany: vi.fn(async () => ({ count: 0 })) },
        $queryRaw: (...a: unknown[]) => dbMock.queryRaw(...a),
    },
}))

const tokensMock = vi.hoisted(() => ({
    generateVerificationToken: vi.fn(async (email: string) => ({ identifier: email, token: "verify-token", expires: new Date(3600000) })),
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
const afterTasks = vi.hoisted(() => [] as Array<() => unknown>)
vi.mock("next/server", () => ({ after: (fn: () => unknown) => { afterTasks.push(fn) } }))
/** Run what the action deferred until after its answer. */
async function flushAfter() {
    while (afterTasks.length) await afterTasks.shift()!()
}
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const authHelpers = vi.hoisted(() => ({ getAuthenticatedUserOrNull: vi.fn(), emailVerificationRequired: vi.fn().mockResolvedValue(false) }))
vi.mock("@/lib/auth-helpers", () => authHelpers)

import { registerUser, resendVerificationEmail, resetPasswordWithToken } from "@/app/auth/actions"
import { verifyEmailToken } from "@/app/auth/verify-email/actions"
import { getSignupCheckpointState } from "@/app/auth/signup/confirmation/actions"

const PHANTOM_EMAIL = "maria@example.gr"

/**
 * The ONE answer signup gives for any address that has a row, claimed or not
 * (security review 2026-11-25, M3). An unclaimed row's owner gets the claim
 * link by email; the answer itself tells the typist nothing more.
 */
const ACCOUNT_EXISTS_ANSWER = { success: false, code: "ACCOUNT_EXISTS" }

/** The row customer.service createCustomer writes for a customer the advisor typed in. */
const PHANTOM_ROW = {
    id: "phantom-1",
    email: PHANTOM_EMAIL,
    name: "Μαρία Παπαδοπούλου",
    roles: "policyholder",
    emailVerified: null,
    lastActiveAt: null,
    aiProcessingConsentVersion: "agent-attested:v1:agent-9",
    termsVersionAccepted: null,
}
/** A person's account: claimed on one of the app's own paths. */
const CLAIMED_ROW = { ...PHANTOM_ROW, termsVersionAccepted: "GR-GA-2026.10.22", aiProcessingConsentVersion: null }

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
    afterTasks.length = 0
    authHelpers.getAuthenticatedUserOrNull.mockResolvedValue(null)
    dbMock.userFindUnique.mockResolvedValue(PHANTOM_ROW)
    dbMock.queryRaw.mockResolvedValue([]) // password IS NULL — the column is null for every real account too
    dbMock.inviteFindUnique.mockResolvedValue(null)
    adminMock.lookup.mockResolvedValue({ status: "absent" })
    supabaseMock.signUp.mockResolvedValue({ data: { user: { id: "sb-new" } }, error: null })
    supabaseMock.signInWithPassword.mockResolvedValue({ error: null })
    dbMock.userUpdate.mockResolvedValue({ id: PHANTOM_ROW.id })
    dbMock.verificationDelete.mockResolvedValue({})
    adminMock.createUser.mockResolvedValue({ data: { user: { id: "sb-claimed" } }, error: null })
    adminMock.deleteUser.mockResolvedValue({ data: {}, error: null })
    adminMock.updateUserById.mockResolvedValue({ error: null })
})

describe("guard: signup over a phantom without token or verification creates no session", () => {
    it("no token → nothing is created, the inbox gets a claim link", async () => {
        const result = await registerUser(signupForm())

        expect(result).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expect(result).not.toHaveProperty("redirect")
        expectNoSessionAndNoWrite()
        // Sent after the answer, so its time tells nothing (review of #422, M-1).
        expect(sendEmail).not.toHaveBeenCalled()
        await flushAfter()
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
        expect(result).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expectNoSessionAndNoWrite()
    })

    it("a spent or expired invite for this address proves nothing either", async () => {
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: PHANTOM_EMAIL, consumedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) })
        expect(await registerUser(signupForm({ token: "tok-spent" }))).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: PHANTOM_EMAIL, consumedAt: null, expiresAt: new Date(Date.now() - 1000) })
        expect(await registerUser(signupForm({ token: "tok-expired" }))).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expectNoSessionAndNoWrite()
    })

    it("a live invite sent to THIS address proves nothing either (security review C2)", async () => {
        // Any signed-in account could mint an invite for any address through
        // POST /api/v1/invites and read the token back; with it, this form
        // adopted the row, set the submitter's password and signed them in.
        dbMock.inviteFindUnique.mockResolvedValue({ inviteeEmail: "Maria@Example.gr", consumedAt: null, expiresAt: new Date(Date.now() + 86_400_000) })
        const result = await registerUser(signupForm({ token: "tok-good" }))
        expect(result).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expectNoSessionAndNoWrite()
        // The claim link still goes to the inbox — the real person finishes there.
        await flushAfter()
        expect((sendEmail.mock.calls as unknown as Array<[{ to: string }]>)[0][0].to).toBe(PHANTOM_EMAIL)
    })

    it("keeps English and a paid plan choice when the verification link opens a separate tab", async () => {
        dbMock.userFindUnique.mockResolvedValue(null)
        dbMock.userCreate.mockResolvedValue({ id: "new-plan" })
        const result = await registerUser(signupForm({
            email: "new@example.gr", language: "en", selectedPlan: "ph-plus", selectedBilling: "annual",
        }))
        expect(result).toMatchObject({ redirect: "/auth/signup/confirmation?role=policyholder&lang=en&plan=ph-plus&billing=annual" })
        expect(dbMock.userCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                policyholderProfile: { create: { preferences: { selectedPlan: "ph-plus", selectedBilling: "annual" } } },
            }),
        }))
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

describe("signup does not tell an advisor's customer apart from an account (security review M3)", () => {
    it("claimed and unclaimed rows get the same answer; only the unclaimed one's inbox gets a link", async () => {
        dbMock.userFindUnique.mockResolvedValue(CLAIMED_ROW)
        const claimed = await registerUser(signupForm())
        expect(sendEmail).not.toHaveBeenCalled()
        dbMock.userFindUnique.mockResolvedValue(PHANTOM_ROW)
        const unclaimed = await registerUser(signupForm())
        expect(unclaimed).toEqual(claimed)
        await flushAfter()
        expect(sendEmail).toHaveBeenCalledTimes(1)
        expect(supabaseMock.signUp).not.toHaveBeenCalled()
    })
})

describe("an address someone already uses is a sign-in, in the reader's language (A18)", () => {
    it("a claimed account → ACCOUNT_EXISTS, no sign-up attempted", async () => {
        dbMock.userFindUnique.mockResolvedValue(CLAIMED_ROW)
        const greek = await registerUser(signupForm())
        expect(greek).toMatchObject({ success: false, code: "ACCOUNT_EXISTS" })
        expect((greek as { error: string }).error).toMatch(/Υπάρχει ήδη λογαριασμός/)
        const english = await registerUser(signupForm({ language: "en" }))
        expect((english as { error: string }).error).toMatch(/^An account with this email already exists/)
        expect(supabaseMock.signUp).not.toHaveBeenCalled()
        // The claim marker decides, so an auth outage cannot flip the answer.
        expect(adminMock.lookup).not.toHaveBeenCalled()
    })

    it("an identity minted OUTSIDE the app over an unclaimed row is not an account (security review C1)", async () => {
        // A direct call to Supabase with the public anon key creates one for any
        // address. The real person signing up gets the claim link, not
        // «account exists» — which would have left them only a reset to try.
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-squatter" } })
        expect(await registerUser(signupForm())).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expectNoSessionAndNoWrite()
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

    it("for a CLAIMED account opened in its own session the link confirms the address (paginated lookup, A11)", async () => {
        dbMock.userFindUnique.mockResolvedValue(CLAIMED_ROW)
        authHelpers.getAuthenticatedUserOrNull.mockResolvedValue({ dbUser: { id: CLAIMED_ROW.id } })
        dbMock.verificationFindFirst.mockResolvedValue({ identifier: PHANTOM_EMAIL, token: "verify-token", expires: new Date(Date.now() + 60_000) })
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-77" } })
        const result = await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")
        expect(result).toEqual({ success: true })
        expect(adminMock.updateUserById).toHaveBeenCalledWith("sb-77", { email_confirm: true })
    })

    it("review of #422, M-3: anyone else's click certifies nothing — sign in, or set a new password", async () => {
        // Someone registered the address first (no inbox needed); the owner —
        // or a mail scanner — opens the verify link in a browser with no session.
        dbMock.userFindUnique.mockResolvedValue(CLAIMED_ROW)
        dbMock.verificationFindFirst.mockResolvedValue({ identifier: PHANTOM_EMAIL, token: "verify-token", expires: new Date(Date.now() + 60_000) })
        const result = await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")
        expect(result).toMatchObject({ success: true, needsSession: true })
        expect((result as { signInPath: string }).signInPath).toMatch(/^\/auth\/signin\?callbackUrl=%2Fauth%2Fverify-email%3Ftoken%3Dverify-token/)
        expect((result as { setPasswordPath: string }).setPasswordPath).toContain("/auth/reset-password?token=reset-token")
        expect(dbMock.userUpdate).not.toHaveBeenCalled()
        expect(dbMock.verificationDelete).not.toHaveBeenCalled() // kept for the return trip
        // Another account's session is no better.
        authHelpers.getAuthenticatedUserOrNull.mockResolvedValue({ dbUser: { id: "someone-else" } })
        expect(await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")).toMatchObject({ needsSession: true })
        expect(dbMock.userUpdate).not.toHaveBeenCalled()
    })

    it("an unclaimed row still leads to the password step when an identity exists (security review C1)", async () => {
        dbMock.verificationFindFirst.mockResolvedValue({ identifier: PHANTOM_EMAIL, token: "verify-token", expires: new Date(Date.now() + 60_000) })
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-squatter" } })
        const result = await verifyEmailToken("verify-token", PHANTOM_EMAIL, "el")
        expect((result as { setPasswordPath?: string }).setPasswordPath).toContain("&claim=1")
        // Never confirms an identity someone minted outside the app.
        expect(adminMock.updateUserById).not.toHaveBeenCalled()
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

    it("an ordinary reset of a claimed, proven account sets the password, paginated lookup and all (A11)", async () => {
        dbMock.userFindUnique.mockResolvedValue({ ...CLAIMED_ROW, emailVerified: new Date("2026-10-01") })
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-5" } })
        expect(await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "new-password-1" })).toEqual({ success: true })
        expect(adminMock.updateUserById).toHaveBeenCalledWith("sb-5", { password: "new-password-1" })
        expect(adminMock.createUser).not.toHaveBeenCalled()
        expect(adminMock.deleteUser).not.toHaveBeenCalled()
    })

    it("an unclaimed row with an identity minted outside the app: the inbox owner REPLACES it and accepts the terms (security review C1, M2)", async () => {
        // A squatter's identity (or an identity a half-finished earlier claim
        // created) must not survive with its sessions; and the person
        // completing the row accepts the terms themselves — the old "found"
        // branch set a password and recorded nothing, attestation intact.
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-squatter" } })
        const refused = await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw", language: "el" })
        expect(refused).toMatchObject({ success: false, code: "TERMS_REQUIRED" })
        expect(adminMock.deleteUser).not.toHaveBeenCalled()
        expect(adminMock.updateUserById).not.toHaveBeenCalled()

        const result = await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw", language: "el", termsAccepted: true })
        expect(result).toEqual({ success: true, claimed: true })
        expect(adminMock.deleteUser).toHaveBeenCalledWith("sb-squatter")
        expect(adminMock.deleteUser.mock.invocationCallOrder[0]).toBeLessThan(adminMock.createUser.mock.invocationCallOrder[0])
        expect(adminMock.updateUserById).not.toHaveBeenCalled()
        const update = dbMock.userUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
        expect(update.data.termsVersionAccepted).toEqual(expect.any(String))
        expect(update.data.aiProcessingConsentVersion).toBeNull()
        expect(tokensMock.consumePasswordResetToken).toHaveBeenCalledWith(PHANTOM_EMAIL, "reset-token")
    })

    it("a claimed account whose address was never proven: the reset replaces the identity, ending a squatter's sessions (security review H1)", async () => {
        dbMock.userFindUnique.mockResolvedValue({ ...CLAIMED_ROW, emailVerified: null })
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-registered-first" } })
        expect(await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw" })).toEqual({ success: true })
        expect(adminMock.deleteUser).toHaveBeenCalledWith("sb-registered-first")
        expect(adminMock.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: PHANTOM_EMAIL, password: "owner-chosen-pw", email_confirm: true }))
        // The emailed token proved the inbox.
        expect(dbMock.userUpdate).toHaveBeenCalledWith({ where: { id: PHANTOM_ROW.id }, data: { emailVerified: expect.any(Date) } })
    })

    it("a failed identity replacement claims nothing and spends no token", async () => {
        adminMock.lookup.mockResolvedValue({ status: "found", user: { id: "sb-squatter" } })
        adminMock.deleteUser.mockResolvedValue({ data: null, error: { code: "unexpected_failure", status: 500 } })
        const result = await resetPasswordWithToken({ email: PHANTOM_EMAIL, token: "reset-token", password: "owner-chosen-pw", termsAccepted: true })
        expect(result).toMatchObject({ success: false })
        expect(adminMock.createUser).not.toHaveBeenCalled()
        expect(dbMock.userUpdate).not.toHaveBeenCalled()
        expect(tokensMock.consumePasswordResetToken).not.toHaveBeenCalled()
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

describe("the public auth actions refuse a malformed call cleanly (security review L2)", () => {
    it("a non-string or oversized field is an invalid request, never a thrown error", async () => {
        for (const payload of [
            { email: 42, token: "t", password: "long-enough-1" },
            { email: PHANTOM_EMAIL, token: { $ne: null }, password: "long-enough-1" },
            { email: PHANTOM_EMAIL, token: "t".repeat(500), password: "long-enough-1" },
            { email: PHANTOM_EMAIL, token: "t", password: "long-enough-1", termsAccepted: "true" },
        ]) {
            const result = await resetPasswordWithToken(payload as any)
            expect(result).toMatchObject({ success: false })
            expect((result as { error: string }).error).toMatch(/Μη έγκυρο αίτημα/)
        }
        expect(tokensMock.validatePasswordResetToken).not.toHaveBeenCalled()
        expect(await verifyEmailToken({} as any, PHANTOM_EMAIL, "el")).toMatchObject({ success: false })
        expect(await verifyEmailToken("t", 7 as any, "fr" as any)).toMatchObject({ success: false, error: expect.stringMatching(/Λείπει/) })
        expect(dbMock.verificationFindFirst).not.toHaveBeenCalled()
    })
})

describe("verification delivery", () => {
    it("keeps the created account and offers a retry if signup email fails", async () => {
        dbMock.userFindUnique.mockResolvedValue(null)
        dbMock.userCreate.mockResolvedValue({ id: "new" })
        sendEmail.mockResolvedValueOnce({ success: false })
        const result = await registerUser(signupForm())
        expect(result).toMatchObject({ success: true, redirect: "/auth/signup/confirmation?role=policyholder&delivery=failed" })
        expect(supabaseMock.signInWithPassword).toHaveBeenCalledOnce()
        expect(dbMock.verificationDeleteMany).toHaveBeenCalledWith({ where: { identifier: PHANTOM_EMAIL, token: "verify-token" } })
    })

    it("only discards the new candidate on a transport exception", async () => {
        sendEmail.mockRejectedValueOnce(new Error("not available"))
        expect(await resendVerificationEmail(PHANTOM_EMAIL, "en")).toMatchObject({ success: false, error: expect.stringContaining("previous link") })
        expect(dbMock.verificationDeleteMany).toHaveBeenCalledExactlyOnceWith({ where: { identifier: PHANTOM_EMAIL, token: "verify-token" } })
    })

    it("retires older links after acceptance, preserving aliases and language", async () => {
        expect(await resendVerificationEmail("  QA+check@EXAMPLE.gr  ", "en")).toEqual({ success: true })
        expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
            to: "qa+check@example.gr", text: expect.stringContaining("email=qa%2Bcheck%40example.gr&lang=en"),
        }))
        expect(dbMock.verificationDeleteMany).toHaveBeenCalledWith({ where: {
            identifier: "qa+check@example.gr", expires: { lt: new Date(3600000) },
        } })
        expect(sendEmail.mock.invocationCallOrder[0]).toBeLessThan(dbMock.verificationDeleteMany.mock.invocationCallOrder[0])
    })

    it("does not generate links for invalid addresses", async () => {
        expect(await resendVerificationEmail("not-email")).toMatchObject({ success: false })
        expect(tokensMock.generateVerificationToken).not.toHaveBeenCalled()
    })
})
