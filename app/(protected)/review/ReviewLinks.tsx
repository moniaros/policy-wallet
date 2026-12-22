import Link from "next/link"
import { CalendarCheck, ChevronRight, LifeBuoy } from "lucide-react"
import { getTranslations } from "@/lib/i18n"
import { translator } from "@/lib/i18n/review"

/**
 * The two doors at the top of the home and of prevention. «Έγινε κάτι;» is a full row,
 * not a second pill: it is the one link here somebody may look for with shaking hands.
 */
export function ReviewLinks({ lang }: { lang: "en" | "el" }) {
    const t = translator(lang)
    const incident = getTranslations(lang).incident
    return (
        <nav className="grid gap-2 text-sm sm:grid-cols-2" aria-label={t("title")}>
            <Link
                prefetch={false}
                href="/incident"
                className="pw-card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <LifeBuoy className="size-5 shrink-0 text-status-danger" aria-hidden />
                <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-foreground">{incident.title}</span>
                    <span className="block text-caption text-muted-foreground">{incident.entryHint}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            <Link
                prefetch={false}
                href="/review"
                className="pw-card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <CalendarCheck className="size-5 shrink-0 text-primary dark:text-mint" aria-hidden />
                <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-foreground">{t("title")}</span>
                    <span className="block text-caption text-muted-foreground">{t("entryHint")}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
        </nav>
    )
}
