import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"
import { absoluteUrl, siteConfig } from "@/lib/seo/site"
import { sendEmail, type EmailResult } from "@/lib/email/email-service"
import { escapeHtml } from "@/lib/email/escape-html"
import { resolveAdminNotificationEmail } from "@/lib/email/admin-emails"
import { getBaseTemplate, type Language } from "@/lib/mail-templates"

export type FormType = "contact" | "newsletter"

export interface ContactSubmission {
    name: string
    email: string
    phone?: string
    subject: string
    message: string
}

export interface NewsletterSubmission {
    email: string
    source?: string
}

/** Every value below is attacker-controlled and lands in an HTML email. */
function detailRows(rows: Array<[string, string | undefined]>): string {
    return rows
        .filter(([, value]) => Boolean(value))
        .map(
            ([label, value]) =>
                `<tr>
                    <td style="padding:8px 12px;border:1px solid #e5e7eb;font-weight:600;vertical-align:top;white-space:nowrap;">${escapeHtml(label)}</td>
                    <td style="padding:8px 12px;border:1px solid #e5e7eb;">${escapeHtml(value as string).replaceAll("\n", "<br/>")}</td>
                </tr>`
        )
        .join("")
}

/**
 * Owner alert. `replyTo` is the submitter, so hitting Reply in the admin inbox
 * answers the person who filled in the form.
 */
export async function sendFormAdminAlert(
    payload:
        | { formType: "contact"; submission: ContactSubmission }
        | { formType: "newsletter"; submission: NewsletterSubmission }
): Promise<EmailResult> {
    // Same admin inbox the signup alerts already go to (ADMIN_NOTIFICATION_EMAIL,
    // with a code-level default), so form alerts land wherever ops already looks.
    const to = resolveAdminNotificationEmail()
    const isContact = payload.formType === "contact"
    const submitterEmail = payload.submission.email

    const rows = isContact
        ? detailRows([
              ["Ονοματεπώνυμο", (payload.submission as ContactSubmission).name],
              ["Email", submitterEmail],
              ["Τηλέφωνο", (payload.submission as ContactSubmission).phone || "-"],
              ["Θέμα", (payload.submission as ContactSubmission).subject],
              ["Μήνυμα", (payload.submission as ContactSubmission).message],
          ])
        : detailRows([
              ["Email", submitterEmail],
              ["Πηγή", (payload.submission as NewsletterSubmission).source || "-"],
          ])

    const title = isContact ? "Νέο μήνυμα από τη φόρμα επικοινωνίας" : "Νέα εγγραφή στο newsletter"
    const subject = isContact
        ? `[PolicyWallet] Νέα επικοινωνία: ${(payload.submission as ContactSubmission).subject}`
        : `[PolicyWallet] Νέα εγγραφή newsletter: ${submitterEmail}`

    const html = getBaseTemplate({
        title,
        descriptionHtml: `
            <table style="border-collapse:collapse;width:100%;margin-top:8px;">${rows}</table>
        `,
        footerText: "Αυτόματη ειδοποίηση από τις δημόσιες φόρμες του PolicyWallet.",
    })

    return await sendEmail({ to, subject, html, replyTo: submitterEmail })
}

const contactConfirmationCopy: Record<Language, { subject: string; title: string; description: string }> = {
    el: {
        subject: "Λάβαμε το μήνυμά σας — PolicyWallet",
        title: "Ευχαριστούμε για το μήνυμά σας",
        description:
            "Λάβαμε το αίτημά σας και η ομάδα μας θα επικοινωνήσει μαζί σας το συντομότερο δυνατό, συνήθως εντός δύο εργάσιμων ημερών. Δεν χρειάζεται να κάνετε κάτι άλλο.",
    },
    en: {
        subject: "We received your message — PolicyWallet",
        title: "Thanks for getting in touch",
        description:
            "We have received your message and our team will get back to you as soon as possible, usually within two business days. No further action is needed from you.",
    },
}

/**
 * Nothing the submitter typed goes in here: the address is unverified, so any
 * text we repeated would be a stranger's message, sent under our name.
 */
export async function sendContactConfirmation(params: {
    to: string
    language?: Language
}): Promise<EmailResult> {
    const copy = contactConfirmationCopy[params.language || "el"]

    return await sendEmail({
        to: params.to,
        subject: copy.subject,
        html: getBaseTemplate({ title: copy.title, description: copy.description }),
    })
}

const newsletterWelcomeCopy: Record<Language, { subject: string; title: string; description: string }> = {
    el: {
        subject: "Εγγραφήκατε στο newsletter του PolicyWallet",
        title: "Καλώς ήρθατε",
        description:
            "Η εγγραφή σας ολοκληρώθηκε. Θα λαμβάνετε πρακτικές συμβουλές για τα ασφαλιστήριά σας και ενημερώσεις για το PolicyWallet. Μπορείτε να διαγραφείτε όποτε θέλετε από κάθε email.",
    },
    en: {
        subject: "You are subscribed to the PolicyWallet newsletter",
        title: "Welcome aboard",
        description:
            "Your subscription is confirmed. You will receive practical tips about your insurance policies and PolicyWallet updates. You can unsubscribe at any time from any email.",
    },
}

export async function sendNewsletterWelcome(params: {
    to: string
    language?: Language
}): Promise<EmailResult> {
    const copy = newsletterWelcomeCopy[params.language || "el"]

    return await sendEmail({
        to: params.to,
        subject: copy.subject,
        html: getBaseTemplate({ title: copy.title, description: copy.description }),
    })
}

const planOpeningCopy: Record<Language, { subject: string; description: string; action: string; footer: string }> = {
    el: {
        subject: "Το πλάνο {plan} είναι διαθέσιμο — PolicyWallet",
        description: "Μας ζητήσατε να σας γράψουμε όταν ανοίξουν οι αγορές. Μπορείτε πλέον να δείτε την τιμή και να ενεργοποιήσετε το πλάνο. Η χρέωση γίνεται μόνο αν ολοκληρώσετε την αγορά.",
        action: "Δείτε τα πλάνα",
        footer: "Αυτό είναι το μοναδικό email που ζητήσατε. Διαγράφουμε τη διεύθυνσή σας από αυτή τη λίστα.",
    },
    en: {
        subject: "{plan} is now available — PolicyWallet",
        description: "You asked us to write when purchases open. You can now see the price and start the plan. You are charged only if you complete the purchase.",
        action: "See the plans",
        footer: "This is the only email you asked for. We are deleting your address from this list.",
    },
}

/** The one message a person asked for while purchases were closed (lib/billing/plan-opening.ts). */
export async function sendPlanOpening(params: {
    to: string
    language: Language
    plan: string
}): Promise<EmailResult> {
    const copy = planOpeningCopy[params.language]
    const facts = DEFAULT_PLAN_FACTS.find((plan) => plan.id === params.plan)
    const subject = copy.subject.replace("{plan}", facts?.displayName ?? "PolicyWallet")
    const path = `${params.language === "en" ? "/en" : ""}/pricing${facts?.planType === "agent" ? "?audience=agent" : ""}`

    return await sendEmail({
        to: params.to,
        subject,
        html: getBaseTemplate({
            title: subject.replace(" — PolicyWallet", ""),
            description: copy.description,
            actionUrl: absoluteUrl(path),
            actionLabel: copy.action,
            footerText: copy.footer,
        }),
    })
}

/** The support inbox receives the declaration. Only a verified account
 * mailbox may receive the customer's copy of this transactional receipt. */
export async function sendWithdrawalReceipts(receipt: string, title: string, verifiedEmail: string | null) {
    const message = {
        subject: `PolicyWallet · ${title}`,
        text: receipt,
        html: `<p>${escapeHtml(receipt).replaceAll("\n", "<br>")}</p>`,
    }
    const delivered = async (to: string) => {
        const response = await sendEmail({ to, ...message }).catch(() => null)
        return response?.success && response.messageId !== "dev-outbound-blocked"
    }
    const [support, customer] = await Promise.all([
        delivered(siteConfig.contactEmail),
        verifiedEmail ? delivered(verifiedEmail) : false,
    ])
    if (!support) return "pending" as const
    return customer ? "sent" as const : "recorded" as const
}
