"use client"

import { Mail, Phone } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"

/** Digits and a leading plus: what a phone dials, whatever way the number was typed. */
export const telHref = (phone: string) => `tel:${phone.trim().replace(/(?!^\+)\D/g, "")}`

/**
 * The quickest way to reach the client a row is about: the phone, or the email
 * when there is no phone. Nothing when there is neither. A link, so a phone
 * offers to call or copy it, and so it works from the keyboard.
 */
export function ContactLink({ name, phone, email, className = "" }: { name: string; phone?: string | null; email?: string | null; className?: string }) {
    const { t } = useLanguage()
    const address = email && !isSyntheticNoEmailAddress(email) ? email : null
    if (!phone && !address) return null
    const label = `${phone ? t.a11yLabels.callClient : t.a11yLabels.emailClient}: ${name}`
    const Icon = phone ? Phone : Mail
    return (
        <a
            href={phone ? telHref(phone) : `mailto:${address}`}
            onClick={(event) => event.stopPropagation()}
            aria-label={label}
            title={phone || address || undefined}
            className={`pw-soft-button h-11 w-11 shrink-0 px-0 ${className}`}
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
        </a>
    )
}
