import { Phone } from "lucide-react"
import type { Translations } from "@/contexts/LanguageContext"
import { EMERGENCY_SERVICES, type EmergencyService } from "@/lib/incidents/catalogue"

/** Public emergency numbers as full-size call buttons. Public services only, from one table. */
export function EmergencyCalls({
    services,
    title,
    body,
    copy,
    language,
}: {
    services: readonly EmergencyService[]
    title?: string
    body?: string
    copy: Pick<Translations["incident"], "callAria">
    language: "el" | "en"
}) {
    if (services.length === 0) return null
    return (
        <section
            className="rounded-2xl border border-status-danger-edge bg-status-danger-tint p-4"
            data-testid="emergency-calls"
            aria-label={title}
        >
            {title && <h2 className="text-body font-semibold text-status-danger">{title}</h2>}
            {body && <p className="mt-1 text-sm leading-relaxed text-foreground">{body}</p>}
            <ul className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${title || body ? "mt-3" : ""}`}>
                {services.map((id, index) => {
                    const { number, label } = EMERGENCY_SERVICES[id]
                    return (
                        <li key={id} className={`min-w-0 ${index === 0 && services.length % 2 === 1 ? "col-span-2 sm:col-span-1" : ""}`}>
                            <a
                                href={`tel:${number}`}
                                aria-label={copy.callAria.replace("{name}", label[language]).replace("{number}", number)}
                                className="flex min-h-14 items-center gap-3 rounded-xl border border-status-danger-edge bg-card px-3 py-2 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                            >
                                <Phone className="h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
                                <span className="min-w-0">
                                    <span className="block text-title font-semibold leading-tight tabular-nums">{number}</span>
                                    <span className="block text-caption leading-tight text-muted-foreground">{label[language]}</span>
                                </span>
                            </a>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
