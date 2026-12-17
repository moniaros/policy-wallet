/**
 * The email that completes an advisor-created account nobody has claimed yet
 * (lib/auth/account-claim.ts). Unlike a password-reset email it says plainly
 * that the account is not finished and that ignoring it is safe — the person
 * reading it may not be the person who typed their address somewhere.
 *
 * Shared by every door that meets an unclaimed row: signup
 * (registerUser → the verify link), /auth/claim, and the emailed-code reset
 * (app/api/auth/reset-password).
 */

import { getTranslations } from "@/lib/i18n"
import { generatePasswordResetToken } from "@/lib/tokens"
import { sendEmail } from "@/lib/email/email-service"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { rateLimit } from "@/lib/rate-limit"

function appUrl(): string {
    return process.env.NEXTAUTH_URL || "http://localhost:3000"
}

export function getClaimVerificationTemplate(language: "el" | "en", confirmLink: string) {
    const copy = getTranslations(language).auth.claim
    return {
        subject: copy.emailSubject,
        text: `${copy.emailBody}\n\n${confirmLink}\n\n${copy.emailIgnore}`,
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
 * Mail the link that completes the account: a reset token for this address,
 * opened on the set-password page in claim mode (the person chooses the
 * password and accepts the terms there). The token is the proof of the inbox.
 */
export async function sendClaimLink(email: string, language: "el" | "en"): Promise<{ success: boolean }> {
    const address = normalizeEmail(email)
    // Bounded per address: every door that meets an unclaimed row mails this,
    // and each mail replaces the owner's live link (review of #422, L-4).
    const limit = await rateLimit(`auth:claim-mail:${address}`, 3, 15 * 60 * 1000)
    if (!limit.success) return { success: false }
    const resetToken = await generatePasswordResetToken(address)
    const link = `${appUrl()}/auth/reset-password?token=${resetToken.token}&email=${encodeURIComponent(address)}&claim=1${language === "en" ? "&lang=en" : ""}`
    const template = getClaimVerificationTemplate(language, link)
    const result = await sendEmail({ to: address, subject: template.subject, html: template.html }).catch(() => ({ success: false }))
    return { success: Boolean(result?.success) }
}
