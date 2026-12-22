import { Phone } from "lucide-react"
import { assistancePhoneHref } from "@/lib/wallet/assistance-phone"

export function AssistancePhone({ label, number }: { label: string; number: string }) {
    const href = assistancePhoneHref(number)
    const content = (
        <>
            <span>{label}</span>
            <span className="inline-flex min-w-0 items-center gap-1 font-semibold [overflow-wrap:anywhere]">
                {href && <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <bdi dir="ltr">{number}</bdi>
            </span>
        </>
    )
    return href ? (
        <a href={href} className="pw-soft-button inline-flex min-h-11 w-full flex-wrap justify-between gap-1 whitespace-normal py-2 text-left">
            {content}
        </a>
    ) : (
        <p className="flex flex-wrap justify-between gap-1 py-2">{content}</p>
    )
}
