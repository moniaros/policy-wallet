import { z } from "zod"
import * as Sentry from "@sentry/nextjs"
import { createApiError, createApiResponse } from "@/lib/api-utils"
import { rateLimit } from "@/lib/rate-limit"
import { recordOpeningRequest } from "@/lib/billing/plan-opening"
import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"

// PUBLIC_ENDPOINT_AUTH_STRATEGY: rate_limit + zod_payload_validation + honeypot + db_persist

export const runtime = "nodejs"

const paidPlanIds = DEFAULT_PLAN_FACTS.filter((plan) => plan.monthlyEur > 0).map((plan) => plan.id)

const schema = z.object({
    email: z.string().trim().email().max(180),
    locale: z.enum(["el", "en"]).default("el"),
    plan: z.enum(paidPlanIds as [string, ...string[]]),
    billing: z.enum(["monthly", "annual"]).default("monthly"),
    // Honeypot: hidden from humans; a filled value means a bot.
    company: z.string().max(200).optional().default(""),
})

export async function POST(req: Request) {
    const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "anonymous"
    const limit = await rateLimit(String(ip), 8, 10 * 60 * 1000, `plan-opening:${ip}`)
    if (!limit.success) return limit.error!

    const parsed = schema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return createApiError("VALIDATION_ERROR", "Invalid request", 400)

    const { company, email, ...request } = parsed.data
    if (company.trim()) return createApiResponse({ recorded: true }, request.locale)

    try {
        await recordOpeningRequest({ ...request, email: email.toLowerCase() })
    } catch (error) {
        Sentry.captureException(error, { tags: { context: "plan_opening_persist" } })
        return createApiError("PERSIST_FAILED", "Could not record the request", 500, undefined, request.locale)
    }
    // The same answer whether or not the address was already waiting.
    return createApiResponse({ recorded: true }, request.locale)
}
