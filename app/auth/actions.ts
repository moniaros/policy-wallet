"use server"

import { z } from "zod"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { emit } from "@/lib/notifications/dispatch"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/rate-limit"
import { sendEmail } from "@/lib/email/email-service"
import { sendAdminSignupNotificationEmail } from "@/lib/email/admin-emails"
import {
    consumePasswordResetToken,
    generatePasswordResetToken,
    generateVerificationToken,
    validatePasswordResetToken,
} from "@/lib/tokens"
import { isSyntheticPhoneEmail } from "@/lib/auth/phone-auth"
import { LEGAL_POLICY_VERSIONS } from "@/lib/compliance/consent"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { VALID_PLAN_IDS } from "@/lib/pricing/public-pricing-content"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { signupAllowedFor } from "@/lib/auth/registration-gate"
import { applyInviteRedemption } from "@/lib/invites/redeem-invite"
import { createAdminClient, lookupSupabaseAuthUserByEmail } from "@/lib/supabase/admin"
import { addressProvenBy, rowIsClaimed, writeClaim } from "@/lib/auth/account-claim"
import { getTranslations } from "@/lib/i18n"
import { getPostLoginRedirectByRole, getPrimaryRole } from "@/lib/auth/role-routing"

const RegisterSchema = z.object({
    name: z.preprocess((v) => (typeof v === "string" && v.trim().length === 0 ? undefined : v), z.string().min(1).optional()),
    // Email is the account identity — REQUIRED for every role. The mobile
    // field is gone from signup (docs/auth-audit.md §7): it was the synthetic
    // login identifier for email-less accounts, which skipped verification and
    // had no recovery path. The column and the settings field stay.
    email: z.preprocess((value) => {
        if (typeof value !== "string") return value
        const trimmed = value.trim().toLowerCase()
        return trimmed.length === 0 ? undefined : trimmed
    }, z.string().email("Invalid email")),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string().min(8),
    role: z.enum(["policyholder", "agent"]).default("policyholder"),
    language: z.enum(["el", "en"]).default("el"),
    token: z.string().optional(),
    licenseNumber: z.string().optional(),
    agencyName: z.string().optional(),
    termsAccepted: z.boolean().refine((value) => value === true, {
        message: "You must accept the terms and conditions",
    }),
    marketingConsent: z.boolean().optional(),
    selectedPlan: z.enum(VALID_PLAN_IDS).optional(),
    selectedBilling: z.enum(["monthly", "annual"]).optional(),
}).refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
}).refine((data) => (data.role === "agent" ? Boolean(data.name) : true), {
    message: "Name is required for agents",
    path: ["name"],
})
// Agent signup minimum is name + valid mobile + email; license and agency
// details are collected later during agent onboarding (verification stays a
// non-blocking badge — no admin approval is required to start working).

async function getRequestIp() {
    const headerStore = await headers()
    const forwardedFor = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim()
    return forwardedFor || headerStore.get("x-real-ip") || "127.0.0.1"
}

function getEmailVerificationTemplate(language: "el" | "en", confirmLink: string) {
    if (language === "el") {
        return {
            subject: "Επιβεβαίωση Email - PolicyWallet",
            html: `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2>Καλώς ήρθατε στο PolicyWallet</h2>
                    <p>Πατήστε στον σύνδεσμο για να επιβεβαιώσετε τη διεύθυνση email σας.</p>
                    <a href="${confirmLink}" style="display: inline-block; padding: 12px 24px; background-color: #10b981; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">Επιβεβαίωση Email</a>
                </div>
            `,
        }
    }

    return {
        subject: "Confirm your Email - PolicyWallet",
        html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Welcome to PolicyWallet</h2>
                <p>Please click the link below to confirm your email address.</p>
                <a href="${confirmLink}" style="display: inline-block; padding: 12px 24px; background-color: #10b981; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">Verify Email</a>
            </div>
        `,
    }
}

/**
 * The email that starts a claim of an existing, never-claimed row (A1). Unlike
 * the ordinary verification email it says plainly that nothing has been
 * created yet and that ignoring it is safe — the person reading it may not be
 * the person who typed their address into the form.
 */
function getClaimVerificationTemplate(language: "el" | "en", confirmLink: string) {
    const copy = getTranslations(language).auth.claim
    return {
        subject: copy.emailSubject,
        html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>${copy.emailHeading}</h2>
                <p>${copy.emailBody}</p>
                <a href="${confirmLink}" style="display: inline-block; padding: 12px 24px; background-color: #10b981; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">${copy.emailCta}</a>
                <p style="color: #64748b; font-size: 12px;">${copy.emailIgnore}</p>
            </div>
        `,
    }
}

/**
 * Supabase's sign-up errors, in the reader's language. The raw `message` is
 * English ("User already registered") and was returned verbatim into a
 * Greek-default form (journeys audit A18); it can also carry infrastructure
 * detail. Map the stable code, fall back to the generic line.
 */
function signupErrorMessage(language: "el" | "en", error: { code?: string; message?: string; status?: number }) {
    const copy = getTranslations(language).auth.signupErrors
    const code = error.code ?? ""
    const message = (error.message ?? "").toLowerCase()
    if (code === "user_already_exists" || code === "email_exists" || message.includes("already registered")) {
        return { error: copy.accountExists, code: "ACCOUNT_EXISTS" as const }
    }
    if (code === "weak_password" || message.includes("password should")) {
        return { error: copy.weakPassword, code: "WEAK_PASSWORD" as const }
    }
    if (code.startsWith("over_") || error.status === 429) {
        return { error: copy.rateLimited, code: "RATE_LIMITED" as const }
    }
    console.error("[registerUser] Supabase signUp refused", { code: error.code, status: error.status })
    return { error: copy.failed, code: "SIGNUP_FAILED" as const }
}

function getPasswordResetTemplate(language: "el" | "en", resetLink: string) {
    if (language === "el") {
        return {
            subject: "Επαναφορά κωδικού - PolicyWallet",
            html: `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2>Επαναφορά κωδικού</h2>
                    <p>Ζητήθηκε επαναφορά κωδικού για τον λογαριασμό σας.</p>
                    <p>Ο σύνδεσμος ισχύει για 30 λεπτά.</p>
                    <a href="${resetLink}" style="display: inline-block; padding: 12px 24px; background-color: #1e3a8a; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">Επαναφορά κωδικού</a>
                </div>
            `,
        }
    }

    return {
        subject: "Reset your password - PolicyWallet",
        html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Reset your password</h2>
                <p>A password reset was requested for your account.</p>
                <p>This link expires in 30 minutes.</p>
                <a href="${resetLink}" style="display: inline-block; padding: 12px 24px; background-color: #1e3a8a; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">Reset password</a>
            </div>
        `,
    }
}

/**
 * Redeem an invite for the CURRENT session user.
 *
 * The subject is taken from the session, never from the caller, so a leaked
 * token can no longer be spent by a stranger — it can only be spent by someone
 * signed in as the account the invite is for. Anonymous callers get nothing,
 * silently, exactly as an expired or already-consumed token does: whether a
 * token exists is not something an unauthenticated caller should be able to
 * probe.
 */
export async function redeemInvite(token: string) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return
    await applyInviteRedemption(token, authResult.dbUser.id)
}

/**
 * Bilingual auth error. These strings are returned to the client and displayed
 * VERBATIM (setServerError(result.error)), so on the Greek-default app they must
 * be localised at the source — lint:i18n-changed only checks .tsx, so hardcoded
 * English here shipped unflagged.
 */
const authErr = (language: "el" | "en", el: string, en: string) => (language === "el" ? el : en)

export async function registerUser(formData: FormData) {
    // Read language up front — the rate-limit reply below fires before Zod parses it.
    const language: "el" | "en" = formData.get("language") === "en" ? "en" : "el"
    const ip = await getRequestIp()
    const registrationRateLimit = await rateLimit(`auth:register:${ip}`, 5, 15 * 60 * 1000)
    if (!registrationRateLimit.success) {
        return { success: false, error: authErr(language, "Πάρα πολλές προσπάθειες εγγραφής. Δοκιμάστε ξανά σε λίγα λεπτά.", "Too many signup attempts. Please try again in a few minutes.") }
    }

    const data = Object.fromEntries(formData.entries())
    const processedData = {
        ...data,
        termsAccepted: (data.termsAccepted as string) === "true",
        marketingConsent: (data.marketingConsent as string) === "true",
    }

    const validation = RegisterSchema.safeParse(processedData)
    if (!validation.success) {
        return { success: false, error: validation.error.flatten().fieldErrors }
    }

    const { name, email, password, role, token, selectedPlan, selectedBilling } = validation.data

    // The account identity is the email, full stop. Synthetic phone emails are
    // minted for NO new account; existing ones keep signing in through
    // resolveAuthEmailIdentifier (docs/auth-audit.md headline §3).
    // The schema already trims + lowercases; this is the SAME normaliser the
    // agent intake paths use, so a phantom row and the signup that activates
    // it can never disagree on the key.
    const authEmail = normalizeEmail(email)

    // Door 1 of 4. Checked BEFORE supabase.auth.signUp, so a paused signup
    // leaves no auth user behind to reconcile later. Someone an agent invited
    // still gets through — see lib/auth/registration-gate.ts.
    if (!(await signupAllowedFor(authEmail))) {
        return { success: false, error: authErr(language, "Οι νέες εγγραφές είναι προσωρινά κλειστές. Αν σας προσκάλεσε ο ασφαλιστικός σας σύμβουλος, χρησιμοποιήστε τον σύνδεσμο της πρόσκλησης.", "New registrations are paused. If your insurance advisor invited you, use the link in their invitation.") }
    }

    const displayName = name?.trim()?.length
        ? name.trim()
        : role === "agent"
            ? "Agent User"
            : authEmail.split("@")[0]

    const supabase = await createClient()

    try {
        // ── An existing row is never adopted from this form (journeys audit
        // A1; security review 2026-11-25, C2). An advisor's "add customer"
        // creates a password-less row and can attach policies to it; adopting
        // it for whoever signs up first handed a stranger the real customer's
        // documents. An invite token is not proof either: the app gives invite
        // links to the person who CREATES the invite. See lib/auth/account-claim.ts.
        const existingUser = await db.user.findUnique({ where: { email: authEmail } })
        if (existingUser) {
            if (rowIsClaimed(existingUser)) {
                // Someone already USES this address: this is a sign-in, not a
                // signup. Said in the reader's language, with a code the form
                // turns into a sign-in link that keeps an invite's return path (A18).
                return { success: false, error: getTranslations(language).auth.signupErrors.accountExists, code: "ACCOUNT_EXISTS" as const }
            }
            // Unclaimed. Create NOTHING — no auth user (so no password the
            // submitter chose can ever open this row), no session, no write to
            // the row. The inbox owner gets a link; following it leads to
            // choosing a password and accepting the terms, which is where the
            // account is completed (verify-email/actions.ts →
            // resetPasswordWithToken → claimRow).
            const verificationToken = await generateVerificationToken(authEmail)
            const confirmLink = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/verify-email?token=${verificationToken.token}&email=${encodeURIComponent(authEmail)}${language === "en" ? "&lang=en" : ""}`
            const template = getClaimVerificationTemplate(language, confirmLink)
            await sendEmail({ to: authEmail, subject: template.subject, html: template.html })
            return { success: true, verificationPending: true as const }
        }

        const { data: authData, error: authError } = await supabase.auth.signUp({
            email: authEmail,
            password,
            options: {
                data: {
                    full_name: displayName,
                    role,
                    language,
                    ...(selectedPlan ? { selected_plan: selectedPlan } : {}),
                    ...(selectedBilling ? { selected_billing: selectedBilling } : {}),
                },
            },
        })

        if (authError) {
            return { success: false, ...signupErrorMessage(language, authError) }
        }
        if (!authData.user) {
            return { success: false, error: authErr(language, "Η εγγραφή απέτυχε. Δοκιμάστε ξανά.", "Registration failed. Please try again.") }
        }

        let userId = ""

        {
            const newUser = await db.user.create({
                data: {
                    name: displayName,
                    email: authEmail,
                    roles: role,
                    preferredLanguage: language,
                    // Never pre-verified: every account now has a real,
                    // deliverable address and goes through the token flow.
                    emailVerified: null,
                    // Born claimed: the person who just ticked the terms is the
                    // one creating it (lib/auth/account-claim.ts). Written WITH
                    // the row, so a failed audit write below cannot leave an
                    // account its own session is refused on.
                    termsVersionAccepted: LEGAL_POLICY_VERSIONS.terms,
                    privacyVersionAccepted: LEGAL_POLICY_VERSIONS.privacy,
                    consentLocale: language,
                    consentUpdatedAt: new Date(),
                },
            })
            userId = newUser.id
        }

        // The checkbox the user just ticked becomes a RECORD (audit §15): one
        // ConsentAudit row per document plus the version stamps on the user —
        // signup used to validate acceptance and then write nothing. Failure
        // here must not strand a created account, so it is best-effort with
        // the error surfaced to the log, not the user.
        try {
            const headerStore = await headers()
            const consentUserAgent = headerStore.get("user-agent") || null
            const acceptedAt = new Date()
            await db.consentAudit.createMany({
                data: (["terms", "privacy"] as const).map((consentType) => ({
                    userId,
                    consentType,
                    policyVersion: LEGAL_POLICY_VERSIONS[consentType],
                    locale: language,
                    source: "signup",
                    accepted: true,
                    acceptedAt,
                    ipAddress: ip,
                    userAgent: consentUserAgent,
                })),
            })
            await db.user.update({
                where: { id: userId },
                data: {
                    termsVersionAccepted: LEGAL_POLICY_VERSIONS.terms,
                    privacyVersionAccepted: LEGAL_POLICY_VERSIONS.privacy,
                    consentLocale: language,
                    consentUpdatedAt: acceptedAt,
                },
            })
        } catch (consentError) {
            console.error("SIGNUP_CONSENT_RECORD_FAILED:", consentError)
        }

        // Internal ops alert for every completed registration. Scheduled
        // with after() and error-swallowed so it can never delay or fail
        // the signup itself.
        const isInvitedActivation = false
        after(async () => {
            await sendAdminSignupNotificationEmail({
                name: displayName,
                email: authEmail,
                role,
                language,
                isInvitedActivation,
            }).catch(() => null)
        })

        if (role === "agent") {
            await db.agentProfile.upsert({
                where: { userId },
                update: {
                    licenseNumber: validation.data.licenseNumber || "",
                    agencyName: validation.data.agencyName || "",
                    verificationStatus: "pending",
                },
                create: {
                    userId,
                    licenseNumber: validation.data.licenseNumber || "",
                    agencyName: validation.data.agencyName || "",
                    verificationStatus: "pending",
                },
            })
        }

        if (token) {
            // The account was created moments ago and has no session yet, so
            // this is the one caller that legitimately names its own subject.
            await applyInviteRedemption(token, userId)
        }

        {
            const verificationToken = await generateVerificationToken(email)
            const confirmLink = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/verify-email?token=${verificationToken.token}&email=${encodeURIComponent(email)}`
            const template = getEmailVerificationTemplate(language, confirmLink)
            await sendEmail({
                to: email,
                subject: template.subject,
                html: template.html,
            })
        }

        const { error: signInError } = await supabase.auth.signInWithPassword({
            email: authEmail,
            password,
        })

        if (signInError) {
            return { success: true, warning: "Account created but auto-login failed. Please sign in manually." }
        }

        const redirectTarget = `/auth/signup/confirmation?role=${role}${email ? `&email=${encodeURIComponent(email)}` : ""}${selectedPlan ? `&plan=${encodeURIComponent(selectedPlan)}` : ""}${selectedBilling ? `&billing=${selectedBilling}` : ""}`
        return { success: true, redirect: redirectTarget }
    } catch (error) {
        console.error("REGISTER_USER_FATAL:", error)
        if (error instanceof Error) {
            if (error.message.includes("Unique constraint")) {
                return { success: false, error: authErr(language, "Υπάρχει ήδη λογαριασμός με αυτά τα στοιχεία", "User already exists") }
            }
            // Never surface error.message raw. It is English on a Greek-default
            // product, and a database or network failure carries INFRASTRUCTURE
            // detail — seen live on 2026-09-03: «Authentication failed against
            // database server at `aws-1-eu-west-3.pooler.supabase.com`, the
            // provided database credentials for `postgres` are not valid» was
            // rendered inside the sign-up form for every visitor while the
            // production credential was stale. The cause belongs in the log;
            // the visitor gets the same generic line as every other failure.
            console.error("[registerUser] registration failed", error)
        }
        return { success: false, error: authErr(language, "Παρουσιάστηκε μη αναμενόμενο σφάλμα κατά την εγγραφή.", "An unexpected error occurred during registration.") }
    }
}

export async function signOut() {
    const supabase = await createClient()
    await supabase.auth.signOut()
    redirect("/auth/signin")
}

export async function resendVerificationEmail(email: string, language: "el" | "en" = "el") {
    const normalizedEmail = normalizeEmail(email)

    if (isSyntheticPhoneEmail(normalizedEmail)) {
        return { success: true }
    }

    const ip = await getRequestIp()
    const resendRateLimit = await rateLimit(`auth:resend-verification:${ip}:${normalizedEmail}`, 5, 15 * 60 * 1000)
    if (!resendRateLimit.success) {
        return { success: false, error: authErr(language, "Πάρα πολλά αιτήματα email επιβεβαίωσης. Δοκιμάστε ξανά αργότερα.", "Too many verification email requests. Please try again later.") }
    }

    try {
        const verificationToken = await generateVerificationToken(normalizedEmail)
        const confirmLink = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/verify-email?token=${verificationToken.token}&email=${encodeURIComponent(normalizedEmail)}`
        const template = getEmailVerificationTemplate(language, confirmLink)
        const result = await sendEmail({
            to: normalizedEmail,
            subject: template.subject,
            html: template.html,
        })

        if (!result.success) {
            return { success: false, error: result.error || "Failed to send email via provider." }
        }
        return { success: true }
    } catch (error) {
        console.error("Resend verification exception:", error)
        return { success: false, error: authErr(language, "Αποτυχία επαναποστολής email επιβεβαίωσης.", "Failed to resend verification email.") }
    }
}

export async function resetPasswordForEmail(email: string, language: "el" | "en" = "en") {
    const normalizedEmail = normalizeEmail(email)
    const ip = await getRequestIp()

    const resetRateLimit = await rateLimit(`auth:reset-password:${ip}:${normalizedEmail}`, 5, 15 * 60 * 1000)
    if (!resetRateLimit.success) {
        return { success: false, error: authErr(language, "Πάρα πολλές προσπάθειες επαναφοράς κωδικού. Δοκιμάστε ξανά αργότερα.", "Too many password reset attempts. Please try again later.") }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { success: false, error: authErr(language, "Δώστε μια έγκυρη διεύθυνση email.", "Please provide a valid email address.") }
    }

    try {
        const existingUser = await db.user.findUnique({
            where: { email: normalizedEmail },
            select: { id: true },
        })

        if (!existingUser) {
            return { success: true }
        }

        const resetToken = await generatePasswordResetToken(normalizedEmail)
        const resetLink = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/reset-password?token=${resetToken.token}&email=${encodeURIComponent(normalizedEmail)}`
        const template = getPasswordResetTemplate(language, resetLink)
        const result = await sendEmail({
            to: normalizedEmail,
            subject: template.subject,
            html: template.html,
        })

        if (!result.success) {
            return { success: false, error: result.error || "Failed to send password reset email." }
        }

        return { success: true }
    } catch (error) {
        console.error("Reset password exception:", error)
        return { success: false, error: authErr(language, "Αποτυχία αποστολής email επαναφοράς κωδικού.", "Failed to send password reset email.") }
    }
}

/** Where the request came from, for a consent record. */
async function requestOrigin(): Promise<{ ipAddress: string | null; userAgent: string | null }> {
    const headerStore = await headers()
    return { ipAddress: await getRequestIp(), userAgent: headerStore.get("user-agent") || null }
}

export async function resetPasswordWithToken(payload: {
    email: string
    token: string
    password: string
    language?: "el" | "en"
    /** Required only when the reset completes an unclaimed row (see claimUnclaimedRow). */
    termsAccepted?: boolean
}) {
    const language: "el" | "en" = payload.language === "en" ? "en" : "el"
    const email = payload.email.trim().toLowerCase()
    const token = payload.token.trim()
    const password = payload.password

    if (!email || !token) {
        return { success: false, error: authErr(language, "Μη έγκυρο αίτημα επαναφοράς.", "Invalid reset request.") }
    }

    if (password.length < 8) {
        return { success: false, error: authErr(language, "Ο κωδικός πρέπει να έχει τουλάχιστον 8 χαρακτήρες.", "Password must be at least 8 characters.") }
    }

    const tokenValidation = await validatePasswordResetToken(email, token)
    if (!tokenValidation.success) {
        return { success: false, error: tokenValidation.error }
    }

    const row = await db.user.findUnique({
        where: { email: normalizeEmail(email) },
        select: { id: true, name: true, roles: true, emailVerified: true, aiProcessingConsentVersion: true, termsVersionAccepted: true },
    })
    if (!row) {
        return { success: false, error: authErr(language, "Δεν βρέθηκε λογαριασμός για αυτό το αίτημα επαναφοράς.", "Could not find account for this reset request.") }
    }

    // Paginated (A11): the private first-page lookup this replaced answered
    // «Δεν βρέθηκε λογαριασμός» for every account past Supabase's first page.
    const authLookup = await lookupSupabaseAuthUserByEmail(email)
    if (authLookup.status === "unavailable") {
        return { success: false, error: authErr(language, "Η διαμόρφωση ταυτοποίησης του διακομιστή είναι ελλιπής.", "Server auth configuration is incomplete.") }
    }
    const existingIdentityId = authLookup.status === "found" ? authLookup.user.id : null

    // The reset token travelled through this inbox, so whoever holds it owns
    // the address. Two cases replace the identity rather than update it, which
    // ends every session an earlier identity holds:
    //  - the row is UNCLAIMED (security review 2026-11-25, C1/M2): an identity
    //    on it was minted outside the app — a direct Supabase signup, or an
    //    earlier claim attempt that failed half-way — and the person completing
    //    it must accept the terms themselves;
    //  - the row is claimed but its address was never proven (H1): someone
    //    registered the address first, without the inbox, and must not keep a
    //    session once the inbox owner takes the account back.
    if (!rowIsClaimed(row) || !existingIdentityId) {
        return claimRow({ row, email, token, password, language, termsAccepted: payload.termsAccepted === true, existingIdentityId })
    }
    if (!row.emailVerified) {
        const replaced = await replaceIdentity({ row, email, password, language, existingIdentityId })
        if (!replaced.success) return replaced
    } else {
        const { error } = await createAdminClient().auth.admin.updateUserById(existingIdentityId, { password })
        if (error) {
            // Supabase's message is English and names the auth server's rule;
            // the reader gets the localized generic line, the cause goes to the log.
            console.error("[resetPasswordWithToken] password update failed", error)
            return { success: false, error: authErr(language, "Η ενημέρωση του κωδικού απέτυχε. Δοκιμάστε ξανά.", "Could not update the password. Please try again.") }
        }
    }

    if (!row.emailVerified) {
        await db.user.update({ where: { id: row.id }, data: { emailVerified: new Date() } })
    }
    await consumePasswordResetToken(email, token)
    return { success: true }
}

type ResetRow = {
    id: string
    name: string | null
    roles: string
    emailVerified: Date | null
    aiProcessingConsentVersion: string | null
    termsVersionAccepted: string | null
}

/**
 * Give the row a fresh auth identity with the password the inbox owner chose.
 * An earlier identity is DELETED first — deleting is what revokes its
 * sessions and refresh tokens; changing its password would not.
 */
async function replaceIdentity(params: {
    row: ResetRow
    email: string
    password: string
    language: "el" | "en"
    existingIdentityId: string | null
}): Promise<{ success: true } | { success: false; error: string }> {
    const { row, email, password, language, existingIdentityId } = params
    const admin = createAdminClient()
    const failed = { success: false as const, error: authErr(language, "Η ενημέρωση του κωδικού απέτυχε. Δοκιμάστε ξανά.", "Could not update the password. Please try again.") }
    if (existingIdentityId) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(existingIdentityId)
        if (deleteError) {
            console.error("[resetPasswordWithToken] earlier identity could not be removed", { code: deleteError.code, status: deleteError.status })
            return failed
        }
    }
    const { error: createError } = await admin.auth.admin.createUser({
        email: normalizeEmail(email),
        password,
        // The emailed token is the confirmation.
        email_confirm: true,
        app_metadata: { roles: row.roles },
        user_metadata: { role: getPrimaryRole(row.roles), language, ...(row.name ? { full_name: row.name } : {}) },
    })
    if (createError) {
        console.error("[resetPasswordWithToken] auth user creation failed", { code: createError.code, status: createError.status })
        return failed
    }
    return { success: true }
}

/**
 * Complete a row as the inbox owner's account. Only reached from
 * resetPasswordWithToken AFTER its token was validated — not exported, so it
 * is not an endpoint of its own. Idempotent on retry: a half-finished earlier
 * attempt leaves an identity and an unclaimed row, and the retry replaces the
 * identity and writes the claim again (security review M2).
 */
async function claimRow(params: {
    row: ResetRow
    email: string
    token: string
    password: string
    language: "el" | "en"
    termsAccepted: boolean
    existingIdentityId: string | null
}) {
    const { row, email, token, password, language, termsAccepted, existingIdentityId } = params
    const address = normalizeEmail(email)
    // The person completing the account is the one accepting the terms; a
    // tick someone else gave on a signup form is not theirs.
    if (!termsAccepted) {
        return { success: false, error: getTranslations(language).auth.claim.termsRequired, code: "TERMS_REQUIRED" as const }
    }
    // This mints an auth identity, so it asks the registration gate like
    // every other door. An existing row is the invited case the gate always
    // lets through, so this refuses nothing today — it keeps the door counted.
    if (!(await signupAllowedFor(address))) {
        return { success: false, error: authErr(language, "Οι νέες εγγραφές είναι προσωρινά κλειστές. Αν σας προσκάλεσε ο ασφαλιστικός σας σύμβουλος, χρησιμοποιήστε τον σύνδεσμο της πρόσκλησης.", "New registrations are paused. If your insurance advisor invited you, use the link in their invitation.") }
    }

    const replaced = await replaceIdentity({ row, email, password, language, existingIdentityId })
    if (!replaced.success) return replaced

    // The claim is written LAST among the steps that can fail, so a failure
    // above leaves the row unclaimed and the retry starts over.
    await writeClaim({ userId: row.id, aiProcessingConsentVersion: row.aiProcessingConsentVersion, emailVerified: row.emailVerified, language, source: "signup_claim", ...(await requestOrigin()) })

    await consumePasswordResetToken(email, token)
    return { success: true, claimed: true as const }
}

/**
 * /auth/claim: a signed-in session over a row nobody has claimed. With proof
 * of the address on the session (an emailed sign-in link, or a provider that
 * verified the address — `addressProvenBy`), the person accepts the terms here
 * and the row becomes theirs. Without it, nothing is written: the session is
 * ended and the claim link is mailed to the inbox.
 *
 * The subject is the SESSION's address — never a parameter.
 */
export async function claimAccountFromSession(input: { termsAccepted?: unknown; language?: unknown }) {
    const language: "el" | "en" = input?.language === "en" ? "en" : "el"
    const supabase = await createClient()
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error || !user?.email) return { success: false as const, code: "UNAUTHORIZED" as const }
    const address = normalizeEmail(user.email)
    const row = await db.user.findUnique({
        where: { email: address },
        select: { id: true, emailVerified: true, aiProcessingConsentVersion: true, termsVersionAccepted: true, roles: true },
    })
    if (!row) return { success: false as const, code: "UNAUTHORIZED" as const }
    if (rowIsClaimed(row)) return { success: true as const, redirectTo: getPostLoginRedirectByRole(getPrimaryRole(row.roles)) }

    // Verified claims, never a decoded cookie: getClaims checks the token.
    const { data: claimsData } = await supabase.auth.getClaims().catch(() => ({ data: null }))
    const proven = addressProvenBy({ email: address, identities: user.identities ?? [], amr: claimsData?.claims?.amr })

    if (!proven) {
        // Mail the claim link and end this session: whoever holds it has not
        // shown they hold the inbox. Bounded per address, so a session minted
        // outside the app cannot flood the real owner's inbox.
        const limit = await rateLimit(`auth:claim-link:${address}`, 3, 15 * 60 * 1000)
        if (!limit.success) {
            await supabase.auth.signOut().catch(() => null)
            return { success: true as const, code: "LINK_SENT" as const }
        }
        const resetToken = await generatePasswordResetToken(address)
        const link = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/reset-password?token=${resetToken.token}&email=${encodeURIComponent(address)}&claim=1${language === "en" ? "&lang=en" : ""}`
        const template = getPasswordResetTemplate(language, link)
        await sendEmail({ to: address, subject: template.subject, html: template.html }).catch(() => null)
        await supabase.auth.signOut().catch(() => null)
        return { success: true as const, code: "LINK_SENT" as const }
    }

    if (input?.termsAccepted !== true) {
        return { success: false as const, code: "TERMS_REQUIRED" as const, error: getTranslations(language).auth.claim.termsRequired }
    }
    await writeClaim({ userId: row.id, aiProcessingConsentVersion: row.aiProcessingConsentVersion, emailVerified: row.emailVerified, language, source: "session_claim", ...(await requestOrigin()) })
    return { success: true as const, redirectTo: getPostLoginRedirectByRole(getPrimaryRole(row.roles)) }
}

export async function updateUserPassword(password: string) {
    const supabase = await createClient()

    try {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) {
            console.error("[updateUserPassword] password update failed", error)
            return { success: false, error: "Failed to update password" }
        }
        return { success: true }
    } catch {
        return { success: false, error: "Failed to update password" }
    }
}
