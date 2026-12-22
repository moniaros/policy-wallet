import { reportPoolerOutage } from "@/lib/observability/database-outage"
import { z } from "zod"
import { createApiError, createApiResponse } from "@/lib/api-utils"
import { withApiGuard } from "@/lib/api-guard"
import { db } from "@/lib/db"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import {
    CONSENT_COOKIE_NAME,
    DEFAULT_CATEGORIES,
    DEFAULT_COOKIE_MAX_AGE_SECONDS,
    LEGAL_POLICY_VERSIONS,
    type ConsentType,
} from "@/lib/compliance/consent"

const consentBodySchema = z.object({
    // No version field: the server knows which text is in force. A version taken
    // from the request could record consent to a text that does not exist.
    consentType: z.enum(["cookie", "terms", "privacy", "ai_processing"]),
    locale: z.enum(["el", "en"]).default("el"),
    source: z.string().min(1).max(64).default("web"),
    categories: z
        .object({
            necessary: z.boolean().default(true),
            analytics: z.boolean().default(false),
            marketing: z.boolean().default(false),
        })
        .optional(),
})

// L5 audit: anonymous POST is intentional — cookie consent must work before login.
// Unauthenticated callers can only write to consentAudit (by design, rate-limited),
// and ai_processing consent is additionally rejected for anonymous callers below.
// db.user.update is safely gated behind `if (userId)` — no auth bypass possible.
// GET is auth-required; anonymous callers have nothing to read (no userId to scope by).
export const GET = withApiGuard(
    {
        auth: { mode: "user" },
        rateLimit: { limit: 60, windowMs: 60 * 1000, key: ({ auth }) => `consents:get:${auth?.dbUser.id}` },
    },
    async ({ auth }) => {
        const userId = auth!.dbUser.id
        const latest = await db.consentAudit.findMany({
            where: { userId },
            orderBy: { acceptedAt: "desc" },
            take: 10,
            select: { consentType: true, policyVersion: true, acceptedAt: true, locale: true },
        })
        return createApiResponse({ consents: latest })
    }
)

export const POST = withApiGuard(
    {
        auth: { mode: "public" },
        validation: { body: consentBodySchema },
        rateLimit: {
            limit: 30,
            windowMs: 60 * 1000,
            key: ({ ip }) => `consents:post:${ip}`,
        },
    },
    async ({ body, ip, req }) => {
        const payload = body!
        const consentType = payload.consentType as ConsentType
        const locale = payload.locale
        const categories = payload.categories || DEFAULT_CATEGORIES
        const policyVersion = LEGAL_POLICY_VERSIONS[consentType]
        const source = payload.source
        const userAgent = req.headers.get("user-agent") || null

        try {
            const authUser = await getAuthenticatedUserOrNull()
            const userId = authUser?.dbUser.id || null

            // ai_processing consent gates LLM access to the user's documents — it must
            // be attributable to an account, unlike the anonymous cookie banner path.
            if (consentType === "ai_processing" && !userId) {
                return createApiError("UNAUTHORIZED", "AI processing consent requires an authenticated user", 401, undefined, locale)
            }

            const audit = db.consentAudit.create({
                data: {
                    userId,
                    consentType,
                    policyVersion,
                    locale,
                    source,
                    categories,
                    ipAddress: ip,
                    userAgent,
                    accepted: true,
                    acceptedAt: new Date(),
                },
            })

            if (userId) {
                const baseUpdate: Record<string, unknown> = {
                    consentLocale: locale,
                    consentUpdatedAt: new Date(),
                }

                if (consentType === "cookie") {
                    baseUpdate.cookieConsentVersion = policyVersion
                } else if (consentType === "terms") {
                    baseUpdate.termsVersionAccepted = policyVersion
                } else if (consentType === "privacy") {
                    baseUpdate.privacyVersionAccepted = policyVersion
                } else if (consentType === "ai_processing") {
                    baseUpdate.aiProcessingConsentVersion = policyVersion
                }

                await db.$transaction([audit, db.user.update({
                    where: { id: userId },
                    data: baseUpdate,
                })])
            } else {
                await audit
            }
        } catch (error) {
            if (!reportPoolerOutage(error, "consent_persist")) throw error
            return createApiError("SERVICE_UNAVAILABLE", "Consent could not be recorded. Please try again later.", 503, undefined, locale)
        }

        const response = createApiResponse(
            {
                recorded: true,
                consent_type: consentType,
                policy_version: policyVersion,
                locale,
                source,
            },
            locale
        )

        if (consentType === "cookie") {
            // Plain JSON, NOT serializeConsentCookie(): `response.cookies.set()`
            // percent-encodes the value on its way into Set-Cookie. Handing it a
            // pre-encoded string wrote `%257B%2522…` — a value the browser-side
            // reader could not parse, so this response silently CLOBBERED the good
            // cookie the banner had just written and every later page load asked
            // for consent again. See lib/compliance/consent.ts.
            response.cookies.set(CONSENT_COOKIE_NAME, JSON.stringify({
                consentType,
                policyVersion,
                locale,
                categories,
                acceptedAt: new Date().toISOString(),
            }), {
                path: "/",
                httpOnly: false,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                maxAge: DEFAULT_COOKIE_MAX_AGE_SECONDS,
            })
        }

        return response
    }
)
