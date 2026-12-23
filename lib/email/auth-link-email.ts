import { getBaseTemplate } from "@/lib/mail-templates"
import { escapeHtml } from "@/lib/email/escape-html"

const FALLBACK = {
    el: "Αν το κουμπί δεν λειτουργεί, αντιγράψτε αυτόν τον σύνδεσμο στο πρόγραμμα περιήγησης:",
    en: "If the button does not work, copy this link into your browser:",
} as const

/**
 * The emails that carry one sign-in link (confirm the address, reset the
 * password, claim an account), in the same shell as every other PolicyWallet
 * email. For a new customer this is the first message we send: three separate
 * unbranded copies in two button colours did not look like the site they had
 * just left. The plain link is spelled out because some mail apps drop buttons.
 */
export function authLinkEmail(
    language: "el" | "en",
    link: string,
    copy: { subject: string; title: string; body: string; action: string; ignore: string },
): { subject: string; text: string; html: string } {
    return {
        subject: copy.subject,
        text: `${copy.body}\n\n${link}\n\n${copy.ignore}`,
        html: getBaseTemplate({
            title: copy.title,
            description: copy.body,
            actionUrl: link,
            actionLabel: copy.action,
            legalNotice: `${escapeHtml(copy.ignore)}<br/><br/>${FALLBACK[language]}<br/><span style="word-break: break-all;">${escapeHtml(link)}</span>`,
            footerText: `© ${new Date().getFullYear()} PolicyWallet`,
        }),
    }
}
