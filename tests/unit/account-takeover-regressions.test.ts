import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Account takeover — the security review of 2026-11-25, as regressions
 * (docs/audits/access-changes-security-review-2026-11-25.md).
 *
 * Each case is one of the review's reproductions, run against the REAL code of
 * app/auth/actions.ts, app/auth/verify-email/actions.ts, app/auth/callback/route.ts,
 * app/api/v1/invites/route.ts, lib/auth/account-claim.ts, lib/auth-helpers.ts,
 * lib/services/customer.service.ts and the advisor actions. Only I/O is faked: an
 * in-memory Prisma, Supabase Auth WITH AUTOCONFIRM (as production runs it),
 * email, rate limits. The review ran these as attacks that succeeded; here each
 * asserts the attack is refused AND that the legitimate path beside it still
 * works, so a green run cannot mean "everything is refused".
 *
 * The harness is the reviewer's, kept close to verbatim so the two can be compared.
 */

const S = vi.hoisted(() => ({
    users: [] as any[],
    invites: [] as any[],
    verificationTokens: [] as any[],
    consent: [] as any[],
    grants: [] as any[],
    rels: [] as any[],
    policies: [] as any[],
    authUsers: [] as any[],
    passkeys: [] as any[],
    mail: [] as any[],
    emitted: [] as { event: string; userId: string }[],
    session: null as any,
    sbUser: null as any,
    /** amr of the current token (getClaims / the code exchange). */
    amr: [] as unknown[],
    intent: null as any,
    calls: { signUp: [] as any[], signIn: [] as any[], createUser: [] as any[], updateUserById: [] as any[], deleteUser: [] as any[], signOut: 0, signOutScopes: [] as string[] },
    failUpdateUser: false,
    failNextUserUpdate: false,
    failNextCreateUser: false,
    /** The database commit fails after everything inside the transaction worked. */
    failNextCommit: false,
    /** Supabase's answer to the next address change. */
    refuseAddress: null as null | { message: string },
    afterTasks: [] as Array<() => unknown>,
    seq: 0,
}))

vi.mock("@/lib/db", () => {
    const OPS = ["equals", "in", "notIn", "not", "gt", "gte", "lt", "mode", "startsWith"]
    const isPlain = (v: any) => v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v)
    const flatten = (where: any) => {
        const out: any = {}
        for (const [k, v] of Object.entries(where ?? {})) {
            if (k.includes("_") && isPlain(v) && !Object.keys(v as any).some((x) => OPS.includes(x))) Object.assign(out, v)
            else out[k] = v
        }
        return out
    }
    const match = (row: any, where: any): boolean =>
        Object.entries(flatten(where)).every(([k, v]: [string, any]): boolean => {
            if (k === "OR") return (v as any[]).some((w): boolean => match(row, w))
            if (isPlain(v)) {
                if ("equals" in v) return v.mode === "insensitive" ? String(row[k]).toLowerCase() === String(v.equals).toLowerCase() : row[k] === v.equals
                if ("in" in v) return v.in.includes(row[k])
                if ("notIn" in v) return !v.notIn.includes(row[k])
                if ("not" in v) return row[k] !== v.not
                if ("gt" in v) return row[k] > v.gt
                if ("startsWith" in v) return String(row[k]).startsWith(v.startsWith)
                return true
            }
            return row[k] === v
        })
    const pick = (row: any, select: any) => {
        if (!row) return null
        if (!select) return { ...row }
        const o: any = {}
        for (const k of Object.keys(select)) o[k] = row[k] ?? null
        return o
    }
    const table = (rows: () => any[], prefix: string) => ({
        findUnique: async ({ where, select }: any) => pick(rows().find((r) => match(r, where)), select),
        findFirst: async ({ where, select }: any = {}) => pick(rows().find((r) => match(r, where)), select),
        findMany: async ({ where, select }: any = {}) => rows().filter((r) => match(r, where)).map((r) => pick(r, select)),
        count: async ({ where }: any = {}) => rows().filter((r) => match(r, where)).length,
        create: async ({ data, select }: any) => {
            const row = { id: `${prefix}-${++S.seq}`, createdAt: new Date(), ...data }
            rows().push(row)
            return pick(row, select)
        },
        createMany: async ({ data }: any) => {
            for (const d of data) rows().push({ id: `${prefix}-${++S.seq}`, ...d })
            return { count: data.length }
        },
        update: async ({ where, data, select }: any) => {
            if (prefix === "user" && S.failNextUserUpdate) {
                S.failNextUserUpdate = false
                throw new Error("simulated transient database failure")
            }
            const row = rows().find((r) => match(r, where))
            if (!row) throw new Error(`${prefix} not found`)
            Object.assign(row, data)
            return pick(row, select)
        },
        updateMany: async ({ where, data }: any) => {
            const hit = rows().filter((r) => match(r, where))
            hit.forEach((r) => Object.assign(r, data))
            return { count: hit.length }
        },
        upsert: async ({ where, create, update }: any) => {
            const row = rows().find((r) => match(r, where))
            if (row) return Object.assign(row, update)
            const n = { id: `${prefix}-${++S.seq}`, ...create }
            rows().push(n)
            return n
        },
        delete: async ({ where }: any) => {
            const i = rows().findIndex((r) => match(r, where))
            if (i < 0) throw new Error(`${prefix} not found`)
            return rows().splice(i, 1)[0]
        },
        deleteMany: async ({ where }: any = {}) => {
            const keep = rows().filter((r) => !match(r, where))
            const n = rows().length - keep.length
            rows().splice(0, rows().length, ...keep)
            return { count: n }
        },
    })
    const sink: any[] = []
    const db: any = {
        user: table(() => S.users, "user"),
        invite: table(() => S.invites, "invite"),
        verificationToken: table(() => S.verificationTokens, "vt"),
        consentAudit: table(() => S.consent, "consent"),
        accessGrant: table(() => S.grants, "grant"),
        customerRelationship: table(() => S.rels, "rel"),
        policy: table(() => S.policies, "policy"),
        activityLog: table(() => sink, "log"),
        securityEvent: table(() => sink, "sec"),
        referral: table(() => sink, "ref"),
        agentProfile: table(() => sink, "ap"),
        policyholderProfile: table(() => sink, "pp"),
        passkeyCredential: table(() => S.passkeys, "pk"),
        webAuthnChallenge: table(() => sink, "wc"),
        healthShare: table(() => sink, "hs"),
        $queryRaw: async () => [], // users.password IS NULL — true of every real account too
    }
    // An interactive transaction rolls its rows back when it throws, as Postgres does.
    db.$transaction = async (work: any) => {
        if (typeof work !== "function") return Promise.all(work)
        const tables = [S.users, S.verificationTokens, S.rels, S.grants, S.invites, S.passkeys]
        const before = tables.map((rows) => structuredClone(rows))
        try {
            const result = await work(db)
            if (S.failNextCommit) {
                S.failNextCommit = false
                throw new Error("simulated commit failure")
            }
            return result
        } catch (error) {
            tables.forEach((rows, i) => rows.splice(0, rows.length, ...before[i]))
            throw error
        }
    }
    return { db }
})

vi.mock("@/lib/supabase/server", () => ({
    createClient: async () => ({
        auth: {
            // Production runs with Supabase "Confirm email" OFF: signUp IS a confirmed identity.
            signUp: async ({ email, password }: any) => {
                S.calls.signUp.push({ email, password })
                if (S.authUsers.some((u) => u.email === email)) {
                    return { data: { user: null }, error: { code: "user_already_exists", message: "User already registered", status: 422 } }
                }
                const u = { id: `sb-${++S.seq}`, email, password, email_confirmed_at: new Date().toISOString(), user_metadata: {} }
                S.authUsers.push(u)
                return { data: { user: u, session: {} }, error: null }
            },
            signInWithPassword: async ({ email, password }: any) => {
                S.calls.signIn.push({ email, password })
                const u = S.authUsers.find((x) => x.email === email && x.password === password)
                if (!u) return { data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials" } }
                S.sbUser = u
                return { data: { user: u }, error: null }
            },
            getUser: async () => ({ data: { user: S.sbUser }, error: null }),
            getClaims: async () => ({ data: { claims: { amr: S.amr } }, error: null }),
            exchangeCodeForSession: async () => ({
                data: { user: S.sbUser, session: { access_token: `h.${Buffer.from(JSON.stringify({ amr: S.amr })).toString("base64url")}.s` } },
                error: null,
            }),
            signOut: async (options?: { scope?: string }) => {
                if (options?.scope === "others") {
                    S.calls.signOutScopes.push("others")
                    return { error: null }
                }
                S.calls.signOut++
                S.sbUser = null
                return { error: null }
            },
            updateUser: async (attrs: any) => {
                if (attrs.password && S.failUpdateUser) return { data: { user: null }, error: { code: "unexpected_failure", status: 500 } }
                if (attrs.password && S.sbUser) S.sbUser.password = attrs.password
                return { data: { user: S.sbUser }, error: null }
            },
        },
    }),
}))

// The throwaway client that checks a current password (lib/auth/verify-current-password.ts).
vi.mock("@supabase/supabase-js", () => ({
    createClient: () => ({
        auth: {
            signInWithPassword: async ({ email, password }: any) =>
                S.authUsers.some((u) => u.email === email && u.password === password) ? { error: null } : { error: { code: "invalid_credentials" } },
        },
    }),
}))
vi.mock("@/lib/stripe", () => ({ stripe: { customers: { update: async () => ({}) } } }))
// Both read lib/env, which needs a real environment; billing plays no part here.
vi.mock("@/lib/billing", () => ({ createCheckoutSession: async () => ({}) }))
vi.mock("@/lib/billing/customer-portal", () => ({ openCustomerPortal: async () => ({}) }))

vi.mock("@/lib/supabase/admin", () => ({
    lookupSupabaseAuthUserByEmail: async (email: string) => {
        const u = S.authUsers.find((x) => x.email === email.trim().toLowerCase())
        return u ? { status: "found", user: u } : { status: "absent" }
    },
    getSupabaseAuthUserByEmail: async (email: string) => S.authUsers.find((x) => x.email === email) ?? null,
    createAdminClient: () => ({
        auth: {
            admin: {
                createUser: async (p: any) => {
                    S.calls.createUser.push(p)
                    if (S.failNextCreateUser) {
                        S.failNextCreateUser = false
                        return { data: { user: null }, error: { code: "unexpected_failure", status: 500 } }
                    }
                    if (S.authUsers.some((u) => u.email === p.email)) return { data: { user: null }, error: { code: "email_exists", status: 422 } }
                    const u = { id: `sb-${++S.seq}`, email: p.email, password: p.password, email_confirmed_at: new Date().toISOString(), user_metadata: p.user_metadata ?? {} }
                    S.authUsers.push(u)
                    return { data: { user: u }, error: null }
                },
                getUserById: async (id: string) => ({ data: { user: S.authUsers.find((x) => x.id === id) ?? null }, error: null }),
                deleteUser: async (id: string) => {
                    const i = S.authUsers.findIndex((x) => x.id === id)
                    if (i >= 0) S.authUsers.splice(i, 1)
                    S.calls.deleteUser.push(id)
                    return { data: {}, error: null }
                },
                updateUserById: async (id: string, attrs: any) => {
                    S.calls.updateUserById.push({ id, attrs })
                    if (attrs.email && S.refuseAddress) {
                        const error = S.refuseAddress
                        S.refuseAddress = null
                        return { data: { user: null }, error }
                    }
                    const u = S.authUsers.find((x) => x.id === id)
                    if (u && attrs.password) u.password = attrs.password
                    if (u && attrs.email) u.email = attrs.email
                    if (u && attrs.app_metadata) u.app_metadata = attrs.app_metadata
                    return { data: { user: u }, error: null }
                },
            },
        },
    }),
    syncAuthRoleClaim: async () => ({}),
}))

vi.mock("@/lib/auth-helpers", async (importOriginal) => {
    const actual: any = await importOriginal()
    return { ...actual, getAuthenticatedUserOrNull: async () => S.session }
})
vi.mock("@/lib/api-auth", async (importOriginal) => {
    const actual: any = await importOriginal()
    return {
        ...actual,
        requireApiUser: async () =>
            S.session ? { auth: S.session, roles: String(S.session.dbUser.roles).split(",") } : { error: new Response(null, { status: 401 }) },
    }
})
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ success: true }) }))
vi.mock("@/lib/email/email-service", () => ({
    sendEmail: async (m: any) => {
        S.mail.push(m)
        return { success: true }
    },
}))
vi.mock("@/lib/email/admin-emails", () => ({ sendAdminSignupNotificationEmail: async () => {} }))
vi.mock("@/lib/email/invite-emails", () => ({
    sendPolicyInviteEmail: async (p: any) => {
        S.mail.push({ kind: "policy-invite", ...p })
        return { success: true }
    },
    sendAiConsentRequestEmail: async () => ({ success: true }),
    sendAdvisorInviteEmail: async () => ({ success: true }),
    sendFamilyInviteEmail: async () => ({ success: true }),
}))
vi.mock("@/lib/auth/registration-gate", () => ({
    // Production default: registrations open (the flag fails open).
    signupAllowedFor: async () => true,
    registrationsOpen: async () => true,
    hasOpenInvite: async () => false,
}))
vi.mock("@/lib/auth/oauth-intent", () => ({ consumeOAuthIntent: async () => S.intent }))
vi.mock("@/lib/notifications/dispatch", () => ({ emit: async (e: any) => { S.emitted.push({ event: e.event, userId: e.userId }) }, emitToMany: async () => {} }))
vi.mock("@/lib/logger", () => ({ logger: () => {} }))
vi.mock("@/lib/subscription-entitlements", async (importOriginal) => {
    const actual: any = await importOriginal()
    return {
        ...actual,
        canAgentAddCustomer: async () => ({ allowed: true }),
        canAgentAddPolicyForCustomer: async () => ({ allowed: true }),
        canAgentRunAnalysis: async () => ({ allowed: true }),
    }
})
vi.mock("@/lib/services/customer-resolution.service", () => ({ customerResolutionService: { resolveCustomerCandidates: async () => [] } }))
vi.mock("@/lib/services/ai/ai-service.factory", () => ({ AIServiceFactory: {}, getAIService: () => ({ isAvailable: () => false }) }))
vi.mock("@/lib/services/collaboration.service", () => ({ collaborationService: {} }))
vi.mock("next/headers", () => ({
    headers: async () => new Map([["user-agent", "repro"], ["x-forwarded-for", "203.0.113.7"]]),
    cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }),
}))
vi.mock("next/server", async (importOriginal) => {
    const actual: any = await importOriginal()
    // after() work is collected and run by flushAfter(), so a test can tell what
    // happened in the response from what happened behind it.
    return { ...actual, after: (fn: () => unknown) => { S.afterTasks.push(fn) } }
})
vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT ${url}`)
    },
    notFound: () => {
        throw new Error("NEXT_NOT_FOUND")
    },
}))
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))

// ── fixtures ────────────────────────────────────────────────────────────────
const VICTIM_EMAIL = "maria@example.gr"

function seedVictimPhantom() {
    // Exactly what customer.service createCustomer writes, plus an advisor's upload and attestation.
    S.users.push({ id: "advisor-1", email: "advisor@agency.example", roles: "agent", name: "Real Advisor", emailVerified: new Date(), lastActiveAt: new Date(), termsVersionAccepted: "GR-GA-2026.10.22", preferredLanguage: "el" })
    S.users.push({
        id: "victim-row", email: VICTIM_EMAIL, name: "Μαρία Παπαδοπούλου", roles: "policyholder",
        emailVerified: null, lastActiveAt: null, password: null, contactEmailMissing: false, taxId: null,
        aiProcessingConsentVersion: "agent-attested:v1:advisor-1", termsVersionAccepted: null,
    })
    S.rels.push({ id: "rel-advisor-1", agentUserId: "advisor-1", policyholderUserId: "victim-row", status: "pending_activation", activationStatus: null })
    S.policies.push({ id: "pol-health-1", ownerUserId: "victim-row", createdByUserId: "advisor-1", lineOfBusiness: "health", status: "active" })
}

function signupForm(fields: Record<string, string>) {
    const f = new FormData()
    const all: Record<string, string> = {
        name: "", role: "policyholder", language: "el", termsAccepted: "true", marketingConsent: "false",
        password: "attacker-pw-1", confirmPassword: fields.password ?? "attacker-pw-1", ...fields,
    }
    for (const [k, v] of Object.entries(all)) f.append(k, v)
    return f
}

async function flushAfter() {
    while (S.afterTasks.length) await S.afterTasks.shift()!()
}

async function sessionRow() {
    const { getAuthenticatedUser } = await import("@/lib/auth-helpers")
    return (await getAuthenticatedUser()).dbUser
}

beforeEach(() => {
    vi.stubEnv("AUTH_SECRET", "unit-test-secret")
    for (const k of ["users", "invites", "verificationTokens", "consent", "grants", "rels", "policies", "authUsers", "mail", "passkeys", "emitted"] as const) (S as any)[k].length = 0
    S.session = null
    S.sbUser = null
    S.failNextUserUpdate = false
    S.failNextCreateUser = false
    S.failNextCommit = false
    S.refuseAddress = null
    S.calls = { signUp: [], signIn: [], createUser: [], updateUserById: [], deleteUser: [], signOut: 0, signOutScopes: [] }
    S.failUpdateUser = false
    S.amr = []
    S.intent = null
    S.afterTasks.length = 0
})


/** The one answer signup gives for any address with a row (security review M3). */
const ACCOUNT_EXISTS_ANSWER = { success: false, code: "ACCOUNT_EXISTS" }

const POLICY = { insurerName: "Ethniki", policyNumber: "HL-778899", lineOfBusiness: "health", startDate: "2026-01-01", endDate: "2027-01-01", premiumAmount: 1200 }

/** The real owner proves the inbox: the claim mail's link → the reset page, with their own terms tick. */
async function ownerClaimsThroughInbox(email: string, password: string) {
    const auth = await import("@/app/auth/actions")
    await auth.resetPasswordForEmail(email, "el")
    const token = /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
    return auth.resetPasswordWithToken({ email, token, password, termsAccepted: true })
}

describe("C1 — an identity minted outside the app is not the account", () => {
    it("a direct Supabase signup over an advisor's placeholder gets no row; the real owner gets the account back", async () => {
        seedVictimPhantom()
        // POST {SUPABASE_URL}/auth/v1/signup with the public anon key, under autoconfirm:
        S.authUsers.push({ id: "sb-direct", email: VICTIM_EMAIL, password: "attacker-pw-1", email_confirmed_at: new Date().toISOString() })
        S.sbUser = S.authUsers[0]
        await expect(sessionRow()).rejects.toThrow(/NEXT_REDIRECT \/auth\/claim/)
        const { getAuthenticatedUserOrNull } = await vi.importActual<typeof import("@/lib/auth-helpers")>("@/lib/auth-helpers")
        expect(await getAuthenticatedUserOrNull()).toBeNull()
        // /auth/claim, with no proof on the session: the link goes to the inbox, the session ends, nothing is written.
        const auth = await import("@/app/auth/actions")
        expect(await auth.claimAccountFromSession({ termsAccepted: true })).toEqual({ success: true, code: "LINK_SENT" })
        expect(S.calls.signOut).toBe(1)
        expect(S.mail.at(-1).to).toBe(VICTIM_EMAIL)
        expect(S.users.find((u) => u.id === "victim-row").termsVersionAccepted ?? null).toBeNull()

        // The real Maria signing up is sent the claim link, not «account exists».
        S.mail.length = 0
        expect(await auth.registerUser(signupForm({ email: VICTIM_EMAIL, password: "owner-pw-1" }))).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        // She claims through her inbox: the squatter's identity is deleted (its sessions with it).
        expect(await ownerClaimsThroughInbox(VICTIM_EMAIL, "owner-pw-12")).toEqual({ success: true, claimed: true })
        expect(S.calls.deleteUser).toEqual(["sb-direct"])
        expect(S.authUsers.map((u) => u.password)).toEqual(["owner-pw-12"])
        const row = S.users.find((u) => u.id === "victim-row")
        expect(row.termsVersionAccepted).toEqual(expect.any(String))
        expect(row.aiProcessingConsentVersion).toBeNull()
        S.sbUser = S.authUsers[0]
        expect((await sessionRow()).id).toBe("victim-row")
    })
})

describe("C2 — an invite token is not proof of an inbox", () => {
    it("the invite API returns no token, and a token adopts nothing", async () => {
        seedVictimPhantom()
        S.users.push({ id: "eve-row", email: "eve@attacker.example", roles: "policyholder", name: "Eve", emailVerified: null, lastActiveAt: new Date(), termsVersionAccepted: "GR-GA-2026.10.22" })
        S.session = { dbUser: S.users.find((u) => u.id === "eve-row") }
        const { POST } = await import("@/app/api/v1/invites/route")
        const res = await POST(new Request("https://app.test/api/v1/invites", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ invitee_email: VICTIM_EMAIL, scope: "portfolio" }),
        }))
        const body = await res.json()
        expect(body.data).not.toHaveProperty("token")
        expect(body.data).not.toHaveProperty("invite_link")

        // Even holding the real token (it is in the invitee's inbox), signup adopts nothing.
        const token = S.invites.at(-1).token
        S.session = null
        const { registerUser } = await import("@/app/auth/actions")
        expect(await registerUser(signupForm({ email: VICTIM_EMAIL, password: "eve-chosen-pw-1", token }))).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expect(S.calls.signUp).toEqual([])
        expect(S.calls.signIn).toEqual([])
        expect(S.consent.filter((c) => c.userId === "victim-row")).toHaveLength(0)
    })
})

describe("C3 — a second advisor cannot re-point a placeholder's address", () => {
    it("attaching by email works; moving the address does not, so no reset link reaches the attacker", async () => {
        seedVictimPhantom()
        S.users.push({ id: "mallory-row", email: "mallory@agent.example", roles: "agent", name: "Mallory", emailVerified: null, lastActiveAt: new Date(), termsVersionAccepted: "GR-GA-2026.10.22" })
        S.session = { dbUser: S.users.find((u) => u.id === "mallory-row") }
        const agent = await import("@/app/(protected)/agent/actions")
        expect(await agent.addCustomerManually({ name: "Maria", surname: "", email: VICTIM_EMAIL, phone: "6900000000" })).toMatchObject({ success: true, customerId: "victim-row" })
        expect(await agent.updateCustomerContact({ customerId: "victim-row", email: "inbox@mallory.example" })).toEqual({ success: false, error: "CUSTOMER_ACCOUNT_OWNED" })
        expect(S.users.find((u) => u.id === "victim-row").email).toBe(VICTIM_EMAIL)
        // Nor can the second advisor fill the placeholder.
        expect(await agent.addPolicyForCustomer({ customerId: "victim-row", policy: POLICY })).toEqual({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED" })
        // Control: the advisor who created it still can.
        S.session = { dbUser: S.users.find((u) => u.id === "advisor-1") }
        expect(await agent.addPolicyForCustomer({ customerId: "victim-row", policy: POLICY })).toMatchObject({ success: true })
    })
})

describe("M5 — a fresh real account is a person's account before its first page view", () => {
    it("an advisor cannot write into it, attest for it, or re-point it", async () => {
        const auth = await import("@/app/auth/actions")
        const signed: any = await auth.registerUser(signupForm({ email: "new.person@example.gr", password: "person-pw-1" }))
        expect(signed.redirect).toBeTruthy()
        const real = S.users.find((u) => u.email === "new.person@example.gr")
        expect(real.lastActiveAt ?? null).toBeNull()

        S.users.push({ id: "mallory-row", email: "mallory@agent.example", roles: "agent", name: "Mallory", emailVerified: null, lastActiveAt: new Date(), termsVersionAccepted: "GR-GA-2026.10.22" })
        S.session = { dbUser: S.users.find((u) => u.id === "mallory-row") }
        const agent = await import("@/app/(protected)/agent/actions")
        expect(await agent.addCustomerManually({ name: "N", surname: "", email: "new.person@example.gr", phone: "6900000001", policy: POLICY })).toMatchObject({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED", customerId: real.id })
        expect(await agent.updateCustomerContact({ customerId: real.id, email: "inbox2@mallory.example" })).toEqual({ success: false, error: "CUSTOMER_ACCOUNT_OWNED" })
        S.session = null
        S.sbUser = S.authUsers.find((u) => u.email === "new.person@example.gr")
        expect((await sessionRow()).id).toBe(real.id)
    })
})

describe("M1 — the callback trusts the provider's word, never autoconfirm's stamp", () => {
    it("an OAuth identity the provider did not verify is refused over an existing row", async () => {
        seedVictimPhantom()
        S.sbUser = { id: "sb-oauth", email: VICTIM_EMAIL, email_confirmed_at: "2026-11-25T10:00:00Z", user_metadata: {}, identities: [{ provider: "facebook", identity_data: { email: VICTIM_EMAIL, email_verified: false } }] }
        S.amr = [{ method: "oauth", timestamp: 1 }]
        const { GET } = await import("@/app/auth/callback/route")
        const res = await GET(new Request("https://app.test/auth/callback?code=abc"))
        expect(res.headers.get("location")).toMatch(/auth-code-error/)
        expect(S.calls.signOut).toBe(1)
        const row = S.users.find((u) => u.id === "victim-row")
        expect(row.emailVerified ?? null).toBeNull()
        expect(row.termsVersionAccepted ?? null).toBeNull()
    })

    it("control: Google vouching for the address claims the row with the terms shown under the button", async () => {
        seedVictimPhantom()
        S.sbUser = { id: "sb-google", email: VICTIM_EMAIL, user_metadata: {}, identities: [{ provider: "google", identity_data: { email: VICTIM_EMAIL, email_verified: true } }] }
        S.amr = [{ method: "oauth", timestamp: 1 }]
        S.intent = { role: "policyholder", locale: "el", termsVersion: "GR-GA-2026.10.22", next: "/dashboard" }
        const { GET } = await import("@/app/auth/callback/route")
        const res = await GET(new Request("https://app.test/auth/callback?code=abc"))
        expect(res.headers.get("location")).not.toMatch(/auth-code-error|\/auth\/claim/)
        const row = S.users.find((u) => u.id === "victim-row")
        expect(row.termsVersionAccepted).toBe("GR-GA-2026.10.22")
        expect(row.aiProcessingConsentVersion).toBeNull()
        expect(S.consent.filter((c) => c.userId === "victim-row" && c.source === "oauth_claim")).toHaveLength(2)
    })

    it("control: an emailed sign-in link with no terms on it leads to /auth/claim, which asks for them", async () => {
        seedVictimPhantom()
        S.sbUser = { id: "sb-magic", email: VICTIM_EMAIL, user_metadata: {}, identities: [{ provider: "email", identity_data: { email: VICTIM_EMAIL } }] }
        S.amr = [{ method: "otp", timestamp: 1 }]
        const { GET } = await import("@/app/auth/callback/route")
        const res = await GET(new Request("https://app.test/auth/callback?code=abc"))
        expect(res.headers.get("location")).toBe("https://app.test/auth/claim")
        expect(S.users.find((u) => u.id === "victim-row").termsVersionAccepted ?? null).toBeNull()

        const auth = await import("@/app/auth/actions")
        expect(await auth.claimAccountFromSession({})).toMatchObject({ success: false, code: "TERMS_REQUIRED" })
        expect(await auth.claimAccountFromSession({ termsAccepted: true })).toEqual({ success: true, redirectTo: "/dashboard" })
        expect(S.users.find((u) => u.id === "victim-row").termsVersionAccepted).toEqual(expect.any(String))
        expect(S.calls.signOut).toBe(0)
    })
})

describe("M2 — an interrupted claim cannot be finished without the terms", () => {
    it("the retry replaces the half-made identity and asks for the person's own acceptance", async () => {
        seedVictimPhantom()
        const auth = await import("@/app/auth/actions")
        await auth.resetPasswordForEmail(VICTIM_EMAIL, "el")
        const token = /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
        S.failNextUserUpdate = true
        await expect(auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "owner-pw-12", termsAccepted: true })).rejects.toThrow(/transient/)
        expect(S.authUsers).toHaveLength(1)
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "owner-pw-12" })).toMatchObject({ success: false, code: "TERMS_REQUIRED" })
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "owner-pw-12", termsAccepted: true })).toEqual({ success: true, claimed: true })
        expect(S.authUsers).toHaveLength(1)
        const row = S.users.find((u) => u.id === "victim-row")
        expect(row.aiProcessingConsentVersion).toBeNull()
        expect(row.termsVersionAccepted).toEqual(expect.any(String))
        expect(row.emailVerified).toBeInstanceOf(Date)
    })
})

describe("H1 — registering an address first does not let you accept its advisor", () => {
    it("acceptance needs the inbox; the owner's reset ends the squatter's identity", async () => {
        const auth = await import("@/app/auth/actions")
        const signed: any = await auth.registerUser(signupForm({ email: VICTIM_EMAIL, password: "eve-pw-1234" }))
        expect(signed.redirect).toBeTruthy()
        const eveRow = await sessionRow()

        S.users.push({ id: "advisor-1", email: "advisor@agency.example", roles: "agent", name: "Real Advisor", emailVerified: new Date(), lastActiveAt: new Date(), preferredLanguage: "el", termsVersionAccepted: "GR-GA-2026.10.22" })
        S.session = { dbUser: S.users.find((u) => u.id === "advisor-1") }
        const agent = await import("@/app/(protected)/agent/actions")
        expect(await agent.addCustomerManually({ name: "Maria", surname: "P", email: VICTIM_EMAIL, phone: "6900000002", policy: POLICY })).toMatchObject({ success: false, error: "RELATIONSHIP_NOT_ACCEPTED", customerId: eveRow.id })

        S.session = { dbUser: S.users.find((u) => u.id === eveRow.id) }
        const { acceptAdvisorRelationship } = await import("@/app/(protected)/agent/relationship-actions")
        const rel = S.rels.find((r) => r.agentUserId === "advisor-1" && r.policyholderUserId === eveRow.id)
        expect(await acceptAdvisorRelationship(rel.id)).toEqual({ success: false, error: "EMAIL_NOT_VERIFIED" })
        expect(S.rels.find((r) => r.id === rel.id).status).toBe("pending_activation")
        expect(S.mail.at(-1).to).toBe(VICTIM_EMAIL) // the proof goes to the inbox, not to the session

        // The real Maria resets through her inbox: Eve's identity is replaced, not re-passworded.
        const eveIdentity = S.authUsers.find((u) => u.email === VICTIM_EMAIL).id
        S.session = null
        expect(await ownerClaimsThroughInbox(VICTIM_EMAIL, "maria-pw-12")).toEqual({ success: true })
        expect(S.calls.deleteUser).toEqual([eveIdentity])
        expect(S.users.find((u) => u.id === eveRow.id).emailVerified).toBeInstanceOf(Date)
    })
})

describe("the emailed-code reset follows the same rules (app/api/auth/reset-password)", () => {
    async function postReset(body: Record<string, unknown>) {
        const { POST } = await import("@/app/api/auth/reset-password/route")
        const res = await POST(new Request("https://app.test/api/auth/reset-password", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        }))
        return { status: res.status, body: await res.json() }
    }

    it("H1: a code from the inbox replaces the squatter's identity and proves the address", async () => {
        const auth = await import("@/app/auth/actions")
        await auth.registerUser(signupForm({ email: VICTIM_EMAIL, password: "eve-pw-1234" }))
        const eveIdentity = S.authUsers.find((u) => u.email === VICTIM_EMAIL).id
        S.mail.length = 0
        expect((await postReset({ action: "request_otp", email: VICTIM_EMAIL, language: "en" })).body.code).toBe("otp_sent")
        await flushAfter()
        const mail = S.mail.at(-1)
        expect(mail.subject).toMatch(/reset code/i) // the reader's language (journeys audit B12)
        const otp = /(\d{6})/.exec(mail.text)![1]
        const done = await postReset({ action: "reset_with_otp", email: VICTIM_EMAIL, otp, password: "maria-pw-12", language: "en" })
        expect(done.body.code).toBe("password_updated")
        expect(S.calls.deleteUser).toEqual([eveIdentity])
        expect(S.authUsers.map((u) => u.password)).toEqual(["maria-pw-12"])
        expect(S.users.find((u) => u.email === VICTIM_EMAIL).emailVerified).toBeInstanceOf(Date)
    })

    it("C1: an unclaimed row gets the claim link, never a code that would only set a password", async () => {
        seedVictimPhantom()
        S.authUsers.push({ id: "sb-direct", email: VICTIM_EMAIL, password: "attacker-pw-1", email_confirmed_at: new Date().toISOString() })
        const asked = await postReset({ action: "request_otp", email: VICTIM_EMAIL })
        expect(asked.body.code).toBe("otp_sent") // the same answer as any address
        await flushAfter()
        expect(S.verificationTokens.some((t) => String(t.identifier).startsWith("password_reset_otp:"))).toBe(false)
        expect(S.mail.at(-1).html).toContain("claim=1")
        expect(S.calls.updateUserById).toEqual([])
        expect(S.calls.deleteUser).toEqual([])
    })

    it("review of #422, M-1: the answer is the same body for an unknown, an unclaimed and a claimed address", async () => {
        seedVictimPhantom()
        S.users.push({ id: "claimed-row", email: "known@example.gr", roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date() })
        const bodies = []
        for (const email of ["nobody@example.gr", VICTIM_EMAIL, "known@example.gr"]) {
            const res = await postReset({ action: "request_otp", email })
            bodies.push(JSON.stringify({ status: res.status, body: res.body }))
        }
        expect(new Set(bodies).size).toBe(1)
        // Nothing was sent while answering — the work runs after the response.
        expect(S.mail).toHaveLength(0)
        await flushAfter()
        expect(S.mail.map((m) => m.to).sort()).toEqual(["known@example.gr", VICTIM_EMAIL].sort())
    })

    it("review of #422, H-2: five wrong guesses per address — across codes and IPs — clear every live code", async () => {
        S.users.push({ id: "claimed-row", email: "known@example.gr", roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date() })
        S.authUsers.push({ id: "sb-known", email: "known@example.gr", password: "old-pw-1234", email_confirmed_at: new Date().toISOString() })
        await postReset({ action: "request_otp", email: "known@example.gr" })
        await flushAfter()
        const otp = /(\d{6})/.exec(S.mail.at(-1).text)![1]
        const wrong = otp === "000000" ? "000001" : "000000"
        for (let i = 0; i < 5; i++) {
            expect((await postReset({ action: "reset_with_otp", email: "known@example.gr", otp: wrong, password: "guess-pw-1234" })).body.code).toBe("otp_invalid")
        }
        // The real code no longer works: the address is locked out of code resets for the window.
        const late = await postReset({ action: "reset_with_otp", email: "known@example.gr", otp, password: "owner-pw-1234" })
        expect(late.body.success).toBe(false)
        expect(S.authUsers.find((u) => u.email === "known@example.gr").password).toBe("old-pw-1234")
        expect(S.verificationTokens.filter((t) => String(t.identifier) === "password_reset_otp:known@example.gr")).toHaveLength(0)
    })

    it("a parallel burst gets no more guesses than a slow one: each is counted before it is compared", async () => {
        S.users.push({ id: "claimed-row", email: "known@example.gr", roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date() })
        await postReset({ action: "request_otp", email: "known@example.gr" })
        await flushAfter()
        const otp = /(\d{6})/.exec(S.mail.at(-1).text)![1]
        const wrong = Array.from({ length: 30 }, (_, i) => String((Number(otp) + 1 + i) % 1_000_000).padStart(6, "0"))
        const answers = await Promise.all(wrong.map((code) => postReset({ action: "reset_with_otp", email: "known@example.gr", otp: code, password: "guess-pw-1234" })))
        expect(answers.filter((a) => a.body.code === "otp_invalid").length).toBeLessThanOrEqual(5)
    })

    it("review of #422, H-2: only the newest code is live, and codes are salted per address", async () => {
        S.users.push({ id: "claimed-row", email: "known@example.gr", roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date() })
        for (let i = 0; i < 3; i++) await postReset({ action: "request_otp", email: "known@example.gr" })
        await flushAfter()
        const live = S.verificationTokens.filter((t) => String(t.identifier) === "password_reset_otp:known@example.gr")
        expect(live).toHaveLength(1)
        // The stored hash is not the bare code's hash (it is keyed to the address).
        const otp = /(\d{6})/.exec(S.mail.at(-1).text)![1]
        const { createHash } = await import("node:crypto")
        expect(live[0].token).not.toBe(createHash("sha256").update(otp).digest("hex"))
    })

    it("review of #422, M-2: a reset never leaves a claimed account with no identity", async () => {
        const auth = await import("@/app/auth/actions")
        await auth.registerUser(signupForm({ email: VICTIM_EMAIL, password: "eve-pw-1234" }))
        const row = S.users.find((u) => u.email === VICTIM_EMAIL)
        const eveIdentity = S.authUsers.find((u) => u.email === VICTIM_EMAIL).id

        // Too long for the auth provider (bcrypt reads 72 bytes): refused before anything is deleted.
        await auth.resetPasswordForEmail(VICTIM_EMAIL, "el")
        let token = /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
        const greek = "α".repeat(40) // 80 bytes
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: greek })).toMatchObject({ success: false })
        expect(S.calls.deleteUser).toEqual([])

        // The provider refuses the new identity AFTER the old one was deleted:
        // the row is unclaimed, so no direct signup for the address can own it.
        S.failNextCreateUser = true
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "maria-pw-12" })).toMatchObject({ success: false })
        expect(S.calls.deleteUser).toEqual([eveIdentity])
        expect(S.users.find((u) => u.id === row.id).termsVersionAccepted ?? null).toBeNull()
        S.authUsers.push({ id: "sb-direct", email: VICTIM_EMAIL, password: "attacker-pw-1", email_confirmed_at: new Date().toISOString() })
        S.sbUser = S.authUsers.at(-1)
        await expect(sessionRow()).rejects.toThrow(/NEXT_REDIRECT \/auth\/claim/)
    })
})

describe("the sign-in address changes only once the new inbox confirms it (review 2026-12-22)", () => {
    const OWN = "eve@own.example"
    const NEW = "eve@new.example"
    const eve = () => S.users.find((u) => u.id === "eve")
    const linkToken = () => /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
    const signedInAsEve = () => { S.session = { supabaseUser: { id: "sb-eve" }, dbUser: { ...eve() } } }
    const ask = async (address: string, password = "eve-pw-1234") => (await import("@/app/(protected)/account/actions")).updateEmail(address, password)
    const open = async (token: string, address: string) => (await import("@/app/auth/verify-email/actions")).confirmEmailChange(token, address, "el")
    beforeEach(() => {
        S.users.push({ id: "eve", email: OWN, roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date("2026-01-01"), preferredLanguage: "el" })
        S.authUsers.push({ id: "sb-eve", email: OWN, password: "eve-pw-1234" })
        signedInAsEve()
    })

    it("asking moves nothing: a mistyped address leaves the account signing in as before", async () => {
        expect(await ask(NEW)).toEqual({ success: true, pendingEmail: NEW })
        expect(S.mail.at(-1)).toMatchObject({ to: NEW })
        expect(eve()).toMatchObject({ email: OWN, emailVerified: new Date("2026-01-01") })
        expect(S.calls.updateUserById).toEqual([])
        const { pendingEmailChange } = await import("@/lib/tokens")
        expect(await pendingEmailChange("eve")).toBe(NEW)
    })

    it("opening the link changes both records, spends it, ends older links, and tells the old inbox", async () => {
        S.verificationTokens.push({ identifier: `password_reset:${OWN}`, token: "old-reset", expires: new Date(Date.now() + 60_000) })
        await ask(NEW)
        const token = linkToken()
        expect(await open(token, NEW)).toEqual({ success: true })
        expect(eve().email).toBe(NEW)
        expect(eve().emailVerified.getTime()).toBeGreaterThan(new Date("2026-01-01").getTime())
        expect(S.authUsers.find((u) => u.id === "sb-eve").email).toBe(NEW)
        expect(S.verificationTokens).toEqual([])
        expect(S.mail.at(-1)).toMatchObject({ to: OWN, subject: expect.stringContaining("Το email σας άλλαξε") })
        signedInAsEve()
        expect(await open(token, NEW)).toMatchObject({ success: false })
    })

    it("only the account that asked can finish it, and a newer request replaces the link", async () => {
        await ask(NEW)
        const first = linkToken()
        S.session = null
        expect(await open(first, NEW)).toMatchObject({ success: true, needsSession: true, signInPath: expect.stringContaining("change%3D1") })
        S.users.push({ id: "other", email: "other@example.gr", roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified: new Date() })
        S.session = { supabaseUser: { id: "sb-other" }, dbUser: { ...S.users.at(-1) } }
        expect(await open(first, NEW)).toMatchObject({ success: false })
        expect(S.users.at(-1).email).toBe("other@example.gr")

        signedInAsEve()
        await ask("eve@third.example")
        expect(await open(first, NEW)).toMatchObject({ success: false })
        // A link good for one address is not good for another.
        expect(await open(linkToken(), NEW)).toMatchObject({ success: false })
        expect(eve().email).toBe(OWN)
    })

    it("an open tab is not enough: the current password is asked before anything is mailed", async () => {
        expect(await ask(NEW, "a-guess-1234")).toEqual({ error: "WRONG_PASSWORD" })
        expect(await ask(NEW, "")).toEqual({ error: "WRONG_PASSWORD" })
        // The action is a public endpoint: whatever the browser sends.
        expect(await ask(NEW, { $ne: null } as any)).toEqual({ error: "WRONG_PASSWORD" })
        expect(S.mail).toEqual([])
        expect(S.verificationTokens).toEqual([])
    })

    it("an address with a wallet an advisor prepared answers like one with an account, and is never taken over", async () => {
        await ask(VICTIM_EMAIL)
        const token = linkToken()
        // Prepared between the request and the click: the link refuses.
        seedVictimPhantom()
        expect(await open(token, VICTIM_EMAIL)).toMatchObject({ success: false })
        expect(eve().email).toBe(OWN)
        expect(S.calls.updateUserById).toEqual([])

        // Signup refuses both the same way, so a different answer here would
        // say, to whoever types an address, that an advisor holds this person.
        const prepared = await ask(VICTIM_EMAIL)
        S.users.find((u) => u.id === "victim-row").termsVersionAccepted = "GR-GA-2026.10.22"
        expect(await ask(VICTIM_EMAIL)).toEqual(prepared)
        expect(prepared).toEqual({ error: "EMAIL_IN_USE" })
    })

    it("whatever fails, both records keep the old address and nothing around them is lost", async () => {
        eve().emailVerified = null
        S.users.push({ id: "advisor-1", email: "advisor@agency.example", roles: "agent", termsVersionAccepted: "GR-GA-2026.10.22" })
        S.rels.push({ id: "rel-1", agentUserId: "advisor-1", policyholderUserId: "eve", status: "pending_activation", activationStatus: null, agent: { email: "advisor@agency.example" }, customer: { email: OWN } })
        signedInAsEve()
        const unchanged = () => {
            expect(S.authUsers.find((u) => u.id === "sb-eve").email).toBe(OWN)
            expect(eve()).toMatchObject({ email: OWN, emailVerified: null })
            expect(S.rels[0].status).toBe("pending_activation")
            expect(S.emitted).toEqual([])
        }

        // The database refuses first: Supabase is never asked.
        await ask(NEW)
        S.failNextUserUpdate = true
        expect(await open(linkToken(), NEW)).toMatchObject({ success: false })
        expect(S.calls.updateUserById).toEqual([])
        unchanged()

        // Supabase refuses: the database rolls back, advisor requests included.
        await ask(NEW)
        S.refuseAddress = { message: "A user with this email address has already been registered" }
        expect(await open(linkToken(), NEW)).toMatchObject({ success: false })
        unchanged()

        // Supabase moved and the commit failed: the sign-in address goes back.
        await ask(NEW)
        S.failNextCommit = true
        expect(await open(linkToken(), NEW)).toMatchObject({ success: false })
        unchanged()
    })

    it("a request sent to an unproven address cannot be accepted by proving a different one", async () => {
        eve().emailVerified = null
        S.users.push({ id: "advisor-1", email: "advisor@agency.example", roles: "agent", termsVersionAccepted: "GR-GA-2026.10.22" })
        S.rels.push({ id: "rel-1", agentUserId: "advisor-1", policyholderUserId: "eve", status: "pending_activation", activationStatus: null, agent: { email: "advisor@agency.example" }, customer: { email: OWN } })
        S.grants.push({ id: "g-1", granterUserId: "eve", granteeUserId: "advisor-1", status: "active" })
        signedInAsEve()
        await ask(NEW)
        expect(await open(linkToken(), NEW)).toEqual({ success: true })
        expect(S.rels[0].status).toBe("terminated")
        expect(S.grants[0].status).toBe("revoked")
        expect(S.emitted).toEqual([{ event: "advisor_relationship_ended", userId: "advisor-1" }])
        signedInAsEve()
        const { acceptAdvisorRelationship } = await import("@/app/(protected)/agent/relationship-actions")
        expect(await acceptAdvisorRelationship("rel-1")).toMatchObject({ success: false, error: "NOT_PENDING" })
    })
})

describe("an identity with no account does not keep its address from the owner (review 2026-12-22)", () => {
    const signUp = async () => (await import("@/app/auth/actions")).registerUser(signupForm({ email: VICTIM_EMAIL, password: "maria-pw-12" }))
    const squat = (ageMs: number) => S.authUsers.push({ id: "sb-squat", email: VICTIM_EMAIL, password: "eve-pw-1234", created_at: new Date(Date.now() - ageMs).toISOString() })

    it("signing up replaces it", async () => {
        squat(60 * 60_000)
        expect(await signUp()).toMatchObject({ redirect: expect.any(String) })
        expect(S.calls.deleteUser).toEqual(["sb-squat"])
        expect(S.authUsers.map((u) => u.password)).toEqual(["maria-pw-12"])
        expect(S.users.map((u) => u.email)).toEqual([VICTIM_EMAIL])
    })

    it("but not one that is seconds old (its row may be on the way), nor one with an account", async () => {
        squat(5_000)
        expect(await signUp()).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        S.authUsers[0].created_at = new Date(0).toISOString()
        S.users.push({ id: "row", email: VICTIM_EMAIL, roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22" })
        expect(await signUp()).toMatchObject(ACCOUNT_EXISTS_ANSWER)
        expect(S.calls.deleteUser).toEqual([])
    })
})

describe("the first proof of an inbox ends whoever held the address before (review 2026-12-22)", () => {
    const callback = async () => {
        const { GET } = await import("@/app/auth/callback/route")
        return GET(new Request("https://app.test/auth/callback?code=abc"))
    }
    const magic = { id: "sb-magic", email: VICTIM_EMAIL, password: "eve-pw-1234", user_metadata: {}, identities: [{ provider: "email", identity_data: { email: VICTIM_EMAIL } }] }
    const squatted = (emailVerified: Date | null) => {
        S.users.push({ id: "row", email: VICTIM_EMAIL, roles: "policyholder", termsVersionAccepted: "GR-GA-2026.10.22", emailVerified, preferredLanguage: "el" })
        S.passkeys.push({ id: "pk-eve", userId: "row", credentialID: "cred" })
        S.sbUser = { ...magic, app_metadata: { roles: "policyholder", passkeys: 1 } }
        S.authUsers.push(S.sbUser)
        S.amr = [{ method: "otp", timestamp: 1 }]
    }

    it("a mailed sign-in link replaces the earlier password, ends the other sessions and passkeys, and says so", async () => {
        squatted(null)
        const res = await callback()
        expect(res.headers.get("location")).toBe("https://app.test/dashboard")
        expect(res.headers.get("set-cookie")).toContain("pw_sign_in_notice=access_reset")
        expect(S.sbUser.password).not.toBe("eve-pw-1234")
        expect(S.calls.signOutScopes).toEqual(["others"])
        expect(S.passkeys).toEqual([])
        // Left at 1, the proxy would ask for a passkey nobody holds any more.
        expect(S.sbUser.app_metadata).toEqual({ roles: "policyholder", passkeys: 0 })
        expect(S.users.find((u) => u.id === "row").emailVerified).toBeInstanceOf(Date)
    })

    it("control: an address already proven keeps its password and passkeys", async () => {
        squatted(new Date())
        const res = await callback()
        expect(res.headers.get("location")).toBe("https://app.test/dashboard")
        expect(S.sbUser.password).toBe("eve-pw-1234")
        expect(S.passkeys).toHaveLength(1)
        expect(S.calls.signOutScopes).toEqual([])
        expect(res.headers.get("set-cookie") ?? "").not.toContain("pw_sign_in_notice")
    })

    it("claiming an advisor's prepared wallet does the same", async () => {
        seedVictimPhantom()
        S.sbUser = { ...magic }
        S.authUsers.push(S.sbUser)
        S.amr = [{ method: "otp", timestamp: 1 }]
        await callback()
        const auth = await import("@/app/auth/actions")
        expect(await auth.claimAccountFromSession({ termsAccepted: true })).toEqual({ success: true, redirectTo: "/dashboard" })
        expect(S.sbUser.password).not.toBe("eve-pw-1234")
        expect(S.calls.signOutScopes).toEqual(["others"])
    })

    it("so does a password reset on an address nobody had proven", async () => {
        squatted(null)
        S.session = null
        const auth = await import("@/app/auth/actions")
        await auth.resetPasswordForEmail(VICTIM_EMAIL, "el")
        const token = /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "maria-pw-12" })).toMatchObject({ success: true })
        expect(S.calls.deleteUser).toEqual(["sb-magic"])
        expect(S.passkeys).toEqual([])
        expect(S.emitted).toContainEqual({ event: "password_change", userId: "row" })
    })

    it("a reset on a proven address tells the owner too", async () => {
        squatted(new Date())
        S.session = null
        const auth = await import("@/app/auth/actions")
        await auth.resetPasswordForEmail(VICTIM_EMAIL, "el")
        const token = /token=([0-9a-f-]{36})/.exec(S.mail.at(-1).html)![1]
        expect(await auth.resetPasswordWithToken({ email: VICTIM_EMAIL, token, password: "maria-pw-12" })).toMatchObject({ success: true })
        expect(S.calls.deleteUser).toEqual([])
        expect(S.emitted).toEqual([{ event: "password_change", userId: "row" }])
    })

    // Independent review, C-1: the same squat with no account row yet.
    const google = { id: "sb-google", email: VICTIM_EMAIL, password: "eve-pw-1234", user_metadata: {}, identities: [
        { provider: "email", identity_data: { email: VICTIM_EMAIL } },
        { provider: "google", identity_data: { email: VICTIM_EMAIL, email_verified: true } },
    ] }
    const arrivesWithGoogle = () => {
        S.sbUser = { ...google }
        S.authUsers.push(S.sbUser)
        S.amr = [{ method: "oauth", timestamp: 1 }]
        S.intent = { role: "policyholder", locale: "el", termsVersion: "GR-GA-2026.10.22", next: "/dashboard" }
    }

    it("a first Google sign-in over an address registered at Supabase directly ends that password before the account exists", async () => {
        arrivesWithGoogle()
        const res = await callback()
        expect(res.headers.get("location")).not.toMatch(/auth-code-error/)
        expect(S.users.find((u) => u.email === VICTIM_EMAIL).termsVersionAccepted).toBe("GR-GA-2026.10.22")
        expect(S.sbUser.password).not.toBe("eve-pw-1234")
        expect(S.calls.signOutScopes).toEqual(["others"])
    })

    it("and creates no account when it cannot", async () => {
        arrivesWithGoogle()
        S.failUpdateUser = true
        const res = await callback()
        expect(res.headers.get("location")).toMatch(/auth-code-error/)
        expect(S.users).toEqual([])
        expect(S.sbUser).toBeNull()
    })

    it("a password session does not borrow the owner's Google proof on the claim page", async () => {
        seedVictimPhantom()
        S.sbUser = { ...google }
        S.authUsers.push(S.sbUser)
        S.amr = [{ method: "password", timestamp: 1 }]
        const auth = await import("@/app/auth/actions")
        // The inbox gets a link; the session gets nothing.
        expect(await auth.claimAccountFromSession({ termsAccepted: true })).toEqual({ success: true, code: "LINK_SENT" })
        expect(S.mail.at(-1)).toMatchObject({ to: VICTIM_EMAIL })
        expect(S.users.find((u) => u.id === "victim-row").termsVersionAccepted ?? null).toBeNull()
    })

    it("fails closed: if the earlier access may still stand, nothing is marked proven or claimed", async () => {
        squatted(null)
        S.failUpdateUser = true
        const res = await callback()
        expect(res.headers.get("location")).toMatch(/auth-code-error/)
        expect(S.sbUser).toBeNull()
        expect(S.users.find((u) => u.id === "row").emailVerified).toBeNull()

        S.users.length = 0
        seedVictimPhantom()
        S.sbUser = { ...magic }
        const auth = await import("@/app/auth/actions")
        expect(await auth.claimAccountFromSession({ termsAccepted: true })).toMatchObject({ success: false })
        expect(S.users.find((u) => u.id === "victim-row").termsVersionAccepted ?? null).toBeNull()
    })
})
