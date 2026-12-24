import { localInboxUrl } from "./local-inbox"
import * as Sentry from "@sentry/nextjs"
import { emailDomain, emailFingerprint, redactEmails } from "@/lib/observability/pii"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"
import { outboundDispatchAllowed } from "@/lib/outbound/dispatch-guard"

/**
 * The `error` every sender sees when the recipient is a customer who has NO
 * email (User.contactEmailMissing — lib/identity/synthetic-email.ts). Refused
 * HERE, at the one transport, so no caller has to remember: invites, consent
 * requests, digests, the notification bus and the auth mails all pass through
 * this function. `tests/unit/no-email-sender-refusal.test.ts` pins that this
 * file is the only thing in the repo that talks to the mail provider.
 */
export const RECIPIENT_NOT_CONTACTABLE = "RECIPIENT_NOT_CONTACTABLE"

export interface EmailOptions {
    to: string
    subject: string
    html: string
    text?: string
    from?: string
    /** Where replies go. Lets an admin alert reply straight to the form submitter. */
    replyTo?: string
}

export interface EmailResult {
    success: boolean
    messageId?: string
    error?: string
}

const BREVO_EMAIL_API_URL = "https://api.brevo.com/v3/smtp/email"
const BREVO_ACCOUNT_API_URL = "https://api.brevo.com/v3/account"

function resolveSender(fromOverride?: string): { email: string; name: string } {
    if (fromOverride) {
        const trimmed = fromOverride.trim()
        const match = trimmed.match(/^"?([^"<]+)"?\s*<([^>]+)>$/)
        if (match) {
            return { name: match[1].trim(), email: match[2].trim() }
        }
        return { name: "PolicyWallet", email: trimmed }
    }

    return {
        name: process.env.SENDER_NAME || "PolicyWallet",
        email: process.env.SENDER_EMAIL || "noreply@policywallet.gr",
    }
}

const ENTITIES: Record<string, string> = { nbsp: " ", lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" }

/**
 * The plain-text part, for readers that do not show HTML. It used to open with
 * the stylesheet and drop every address, so a verification email read as CSS
 * with no way to verify. Each link now keeps its address, on its own line.
 */
export function htmlToText(html: string): string {
    return html
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<(head|style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/\s+/g, " ")
        .replace(/<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>(.*?)<\/a>/gi, (_link, _quote, href: string, label: string) => {
            const text = label.replace(/<[^>]*>/g, "").trim()
            const address = href.replace(/^mailto:/i, "")
            return !text || text === address ? address : `${text}:<br>${address}`
        })
        .replace(/<br\b[^>]*>|<\/(p|div|h[1-6]|li|tr|table|ul|ol)>/gi, "\n")
        .replace(/<[^>]*>/g, " ")
        .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (_match, name: string) => ENTITIES[name])
        .replace(/[ \t]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

/**
 * Single outbound email transport for the platform.
 * All transactional and operational emails must go through Brevo.
 */
export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
    // A customer who has no email carries a synthetic address that must never
    // be dispatched — not in production, not as a dev log line. Decided before
    // the environment guard so a test can prove the refusal without reaching
    // the transport guard's throw.
    if (isSyntheticNoEmailAddress(options.to)) {
        return { success: false, error: RECIPIENT_NOT_CONTACTABLE }
    }

    // ENVIRONMENT decides whether mail leaves this process — not whether a
    // credential happens to be present. The previous guard was `if (!apiKey)`,
    // and BREVO_API_KEY is set in `.env.local`, so it never fired locally: this
    // function reached Brevo and mailed real people from a developer's machine
    // and from any test that walked a send path. See lib/outbound/dispatch-guard.ts.
    const dispatch = outboundDispatchAllowed("email", emailFingerprint(options.to))
    if (!dispatch.allowed) {
        console.log(`[email:dev] not sent - ${dispatch.reason}`)
        console.log(`[email:dev] To: ${redactEmails(options.to)}`)
        console.log(`[email:dev] Subject: ${options.subject}`)
        return { success: true, messageId: "dev-outbound-blocked" }
    }

    // A local production build uses the same dispatch guard as live traffic.
    // Fail closed on a broken capture setup, even when a real key is present.
    if (process.env.LOCAL_MAILPIT_PORT && !process.env.VERCEL) {
        const inbox = localInboxUrl()
        if (!inbox) return { success: false, error: "Invalid local mail configuration" }
        const sender = resolveSender(options.from)
        try {
            const response = await fetch(`${inbox}/api/v1/send`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                redirect: "error",
                signal: AbortSignal.timeout(5000),
                body: JSON.stringify({
                    From: { Email: sender.email, Name: sender.name },
                    To: [{ Email: options.to }],
                    Subject: options.subject,
                    HTML: options.html,
                    Text: options.text || htmlToText(options.html),
                }),
            })
            if (response.ok) return { success: true, messageId: "local-inbox" }
        } catch { /* No external fallback. */ }
        return { success: false, error: "Local inbox unavailable" }
    }

    const apiKey = process.env.BREVO_API_KEY

    if (!apiKey) {
        const errorMessage = "BREVO_API_KEY is missing in production environment."
        Sentry.captureMessage(errorMessage, { level: "error" })
        return { success: false, error: errorMessage }
    }

    const sender = resolveSender(options.from)
    const payload = {
        sender,
        to: [{ email: options.to }],
        subject: options.subject,
        htmlContent: options.html,
        textContent: options.text || htmlToText(options.html),
        ...(options.replyTo ? { replyTo: { email: options.replyTo } } : {}),
    }

    try {
        const response = await fetch(BREVO_EMAIL_API_URL, {
            method: "POST",
            headers: {
                "api-key": apiKey,
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body: JSON.stringify(payload),
            // A hung Brevo connection must not eat the serverless budget.
            signal: AbortSignal.timeout(15_000),
        })

        if (!response.ok) {
            const rawBody = await response.text()
            let parsedMessage = rawBody
            try {
                const parsed = JSON.parse(rawBody)
                parsedMessage = parsed?.message || parsed?.code || rawBody
            } catch {
                // keep raw body
            }

            const errorMessage = `Brevo send failed (${response.status}): ${parsedMessage}`
            // Brevo quotes the rejected address back at us, so the provider's own
            // message is redacted too — not just the fields we chose.
            Sentry.captureMessage(redactEmails(errorMessage), {
                level: "error",
                tags: {
                    email_domain: emailDomain(options.to),
                    email_recipient: emailFingerprint(options.to),
                    brevo_status: String(response.status),
                },
            })
            return { success: false, error: errorMessage }
        }

        const result = (await response.json()) as { messageId?: string }
        return { success: true, messageId: result.messageId || "brevo-accepted" }
    } catch (error) {
        Sentry.captureException(error, {
            tags: {
                email_domain: emailDomain(options.to),
                email_recipient: emailFingerprint(options.to),
            },
        })
        return {
            success: false,
            error: error instanceof Error ? error.message : "Unknown Brevo delivery error",
        }
    }
}

export async function verifyEmailConfig(): Promise<boolean> {
    const apiKey = process.env.BREVO_API_KEY
    if (!apiKey) {
        return process.env.NODE_ENV !== "production"
    }

    try {
        const response = await fetch(BREVO_ACCOUNT_API_URL, {
            headers: {
                "api-key": apiKey,
                Accept: "application/json",
            },
            cache: "no-store",
            signal: AbortSignal.timeout(10_000),
        })
        return response.ok
    } catch (error) {
        Sentry.captureException(error)
        return false
    }
}
