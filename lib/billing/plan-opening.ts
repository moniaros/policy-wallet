import * as Sentry from "@sentry/nextjs"
import { db } from "@/lib/db"
import { sendPlanOpening } from "@/lib/email/form-emails"
import { configuredStripeMode, publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"

/**
 * «Tell me when it opens»: one email, once, to a person who wanted a plan
 * while purchases were closed.
 *
 * It is NOT the newsletter. Nobody here joins a mailing list or gets a welcome
 * email, and the address is deleted as soon as the message has gone out. No IP
 * address or browser is stored.
 */
export const PLAN_OPENING = "plan_opening"

export type OpeningRequest = { email: string; locale: "el" | "en"; plan: string; billing: "monthly" | "annual" }

/** One waiting row per address; asking again updates which plan it is about. */
export async function recordOpeningRequest({ email, locale, plan, billing }: OpeningRequest) {
    const data = { locale, source: `${plan}:${billing}` }
    const { count } = await db.formSubmission.updateMany({
        where: { formType: PLAN_OPENING, email, emailSent: false },
        data,
    })
    if (count === 0) await db.formSubmission.create({ data: { ...data, formType: PLAN_OPENING, email } })
}

const BATCH = 200

/**
 * Write to everyone waiting, once the public can really buy. Runs daily.
 *
 * Only a live key with the opening switched on counts: off production a sandbox
 * checkout is «available» too, and must never announce a sale.
 */
export async function announcePlanOpening() {
    const summary = { sent: 0, failed: 0 }
    if (configuredStripeMode() !== "live" || !publicCheckoutAvailability().available) return summary

    const waiting = await db.formSubmission.findMany({
        where: { formType: PLAN_OPENING, emailSent: false },
        orderBy: { createdAt: "asc" },
        take: BATCH,
        select: { id: true, email: true, locale: true, source: true },
    })

    for (const row of waiting) {
        // Claimed before sending: two overlapping runs must not write twice.
        const claim = await db.formSubmission.updateMany({
            where: { id: row.id, emailSent: false },
            data: { emailSent: true },
        })
        if (claim.count === 0) continue

        const result = await sendPlanOpening({
            to: row.email,
            language: row.locale === "en" ? "en" : "el",
            plan: (row.source ?? "").split(":")[0],
        }).catch((error) => ({ success: false, error: String(error), messageId: undefined }))

        if (result.success && result.messageId !== "dev-outbound-blocked") {
            summary.sent++
            await db.formSubmission.delete({ where: { id: row.id } }).catch((error) =>
                Sentry.captureException(error, { tags: { context: "plan_opening_delete" } }))
        } else {
            summary.failed++
            await db.formSubmission.updateMany({ where: { id: row.id }, data: { emailSent: false } })
        }
    }
    if (summary.failed > 0) {
        Sentry.captureMessage(`Plan opening: ${summary.failed} emails not sent`, { level: "error", tags: { context: "plan_opening" } })
    }
    return summary
}
