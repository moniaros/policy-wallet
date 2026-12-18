import Link from "next/link"
import { CalendarCheck, PhoneCall } from "lucide-react"
import { translator } from "@/lib/i18n/review"

export function ReviewLinks({ lang }: { lang: "en" | "el" }) {
    const t = translator(lang)
    return (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label={t("title")}>
            <Link prefetch={false} href="/review" className="pw-soft-button gap-2">
                <CalendarCheck size={17} aria-hidden />
                {t("title")}
            </Link>
            <Link prefetch={false} href="/review?view=help" className="pw-soft-button gap-2">
                <PhoneCall size={17} aria-hidden />
                {t("help")}
            </Link>
        </nav>
    )
}
