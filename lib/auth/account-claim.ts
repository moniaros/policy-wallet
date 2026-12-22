/**
 * Whose account is a `User` row? (journeys audit A1; security review
 * 2026-11-25, C1–C3, H1, M1, M2, M5 — docs/audits/access-changes-security-review-2026-11-25.md)
 *
 * An advisor who adds a customer by email creates a password-less row and can
 * attach policies to it (lib/services/customer.service.ts createCustomer,
 * addPolicyForCustomer). Supabase "Confirm email" is off in production and the
 * app's own verification gate defaults off, so ANY identity carrying the
 * address — a signup form, a direct call to Supabase with the public anon key,
 * an OAuth provider that does not vouch for the address — used to be bound to
 * that row by email alone and landed in a wallet holding someone else's
 * insurance documents.
 *
 * The rule now:
 *
 *  1. A row is CLAIMED once a person, on one of the app's own paths, accepted
 *     the terms on it (`termsVersionAccepted`). Every such path writes it:
 *     a fresh signup (`registerUser`, the OAuth callback's new-row branch), and
 *     the claim of an existing row, which happens ONLY on proof of the inbox —
 *     the emailed reset/claim token (`resetPasswordWithToken`), or an identity
 *     the provider vouches for / an emailed sign-in link (`addressProvenBy`).
 *     An advisor cannot write it, and nothing a model returns can.
 *  2. A session reaches a row only when the row is claimed
 *     (`lib/auth-helpers.ts`). An unclaimed row's session is sent to
 *     /auth/claim, which completes the claim on proof or mails the link.
 *  3. "Has a person ever used this account" — for the advisor's writes, the
 *     AI-consent attestation and the contact edit — is the same marker
 *     (`rowIsClaimed`). The old heuristic (password ∨ emailVerified ∨
 *     lastActiveAt) misread a fresh real account as a placeholder and a
 *     half-claimed placeholder as an account (review M5).
 *  4. An invite token is NOT proof of an inbox: the app hands invite links to
 *     the person who creates the invite (review C2).
 *
 * The structural fix — binding a row to its identity id (`User.authUserId`)
 * — needs a migration and waits for the database (docs/STATUS.md).
 */

import { db } from "@/lib/db"
import { ENDED_RELATIONSHIP_STATUSES } from "@/lib/agent-visibility"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { LEGAL_POLICY_VERSIONS } from "@/lib/compliance/consent"
import { AGENT_ATTESTED_CONSENT_PREFIX } from "@/lib/ai-consent"

/** The column that says a person — not an advisor — accepted the terms on this row. */
export type ClaimSignal = { termsVersionAccepted: string | null }

/** True once a person claimed the row through one of the app's own paths (see the header). */
export function rowIsClaimed(row: ClaimSignal | null | undefined): boolean {
    return typeof row?.termsVersionAccepted === "string" && row.termsVersionAccepted.trim().length > 0
}

/** Sign-in methods whose link or code travelled through the inbox itself. */
const EMAILED_METHODS = new Set(["otp", "magiclink", "recovery", "email_change"])

type IdentityLike = {
    provider?: string | null
    identity_data?: Record<string, unknown> | null
}

/**
 * Does this session prove that the person holds `email`?
 *  - an emailed sign-in link or code established the session (`amr`), or
 *  - it was opened THROUGH a provider (`amr` says `oauth`), and an OAuth
 *    identity carries the same address, which the provider says it verified
 *    (`identity_data.email_verified === true`). The identity alone is not
 *    enough: it stays on the account, so a password session opened by whoever
 *    registered the address first would borrow the owner's proof.
 * Supabase's `email_confirmed_at` is NOT read: under autoconfirm it is
 * stamped on every identity, so it proves nothing (review M1).
 *
 * `amr` must come from a token the auth server issued or verified — the code
 * exchange's session, or `auth.getClaims()` — never a decoded cookie.
 */
export function addressProvenBy(params: {
    email: string
    identities?: readonly IdentityLike[] | null
    amr?: unknown
}): boolean {
    const address = normalizeEmail(params.email)
    if (!address) return false

    const methods = Array.isArray(params.amr)
        ? params.amr.map((entry) => (typeof entry === "string" ? entry : (entry as { method?: unknown })?.method)).filter((m): m is string => typeof m === "string")
        : []
    if (methods.some((m) => EMAILED_METHODS.has(m))) return true
    if (!methods.includes("oauth")) return false

    return (params.identities ?? []).some((identity) => {
        if (!identity || identity.provider === "email" || identity.provider === "phone") return false
        const data = identity.identity_data ?? {}
        const verified = data.email_verified === true || data.email_verified === "true"
        const identityEmail = typeof data.email === "string" ? normalizeEmail(data.email) : ""
        return verified && identityEmail === address
    })
}

/**
 * May this advisor write into an UNCLAIMED placeholder? Only the advisor whose
 * relationship created it — the earliest relationship on the row — while that
 * relationship stands. Any other advisor can attach to a placeholder by email
 * (createCustomer makes a pending request), and must not fill or re-address a
 * person's future wallet (review C3).
 */
export async function isPlaceholderCreator(
    client: { customerRelationship: { findFirst: typeof db.customerRelationship.findFirst } },
    agentUserId: string,
    policyholderUserId: string
): Promise<boolean> {
    const first = await client.customerRelationship.findFirst({
        where: { policyholderUserId },
        orderBy: { createdAt: "asc" },
        select: { agentUserId: true, status: true },
    })
    if (!first || first.agentUserId !== agentUserId) return false
    return !(ENDED_RELATIONSHIP_STATUSES as readonly string[]).includes(first.status)
}

/**
 * The write that makes a row a person's account: their terms and privacy
 * acceptance, the address proven, and an advisor's AI attestation — which
 * stood in for a person who had no account — removed so they decide
 * first-hand. The ONE place a claim is written: the emailed claim
 * (resetPasswordWithToken), /auth/claim, and the OAuth callback.
 *
 * Callers establish proof of the inbox BEFORE calling; this records it.
 */
export async function writeClaim(params: {
    userId: string
    aiProcessingConsentVersion: string | null
    emailVerified: Date | null
    language: "el" | "en"
    source: "signup_claim" | "session_claim" | "oauth_claim"
    /** The terms version the person was shown; defaults to the current one. */
    termsVersion?: string
    ipAddress: string | null
    userAgent: string | null
}): Promise<void> {
    const acceptedAt = new Date()
    const termsVersion = params.termsVersion || LEGAL_POLICY_VERSIONS.terms
    const attested = typeof params.aiProcessingConsentVersion === "string" && params.aiProcessingConsentVersion.startsWith(AGENT_ATTESTED_CONSENT_PREFIX)
    await db.user.update({
        where: { id: params.userId },
        data: {
            emailVerified: params.emailVerified ?? acceptedAt,
            preferredLanguage: params.language,
            ...(attested ? { aiProcessingConsentVersion: null } : {}),
            termsVersionAccepted: termsVersion,
            privacyVersionAccepted: LEGAL_POLICY_VERSIONS.privacy,
            consentLocale: params.language,
            consentUpdatedAt: acceptedAt,
        },
    })
    try {
        await db.consentAudit.createMany({
            data: (["terms", "privacy"] as const).map((consentType) => ({
                userId: params.userId,
                consentType,
                policyVersion: consentType === "terms" ? termsVersion : LEGAL_POLICY_VERSIONS.privacy,
                locale: params.language,
                source: params.source,
                accepted: true,
                acceptedAt,
                ipAddress: params.ipAddress,
                userAgent: params.userAgent,
            })),
        })
    } catch (consentError) {
        // The claim stands on the row's own stamps; the audit trail is logged.
        console.error("ACCOUNT_CLAIM_CONSENT_RECORD_FAILED:", consentError)
    }
}
