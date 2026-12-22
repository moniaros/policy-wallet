import { getTranslations, type Language } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { detectSummaryLanguage } from "@/lib/wallet/summary-language"

/**
 * True when an English reader is about to meet Greek prose.
 *
 * Analysis text is written once, in the language of the owner's account, and
 * the English field is often filled with that same Greek text. The language is
 * read from the text itself, never assumed from which field it came out of.
 * An insurer's name or a policy number inside an English sentence does not
 * count: `detectSummaryLanguage` judges which script carries the prose.
 */
export function isShownInGreek(language: Language, ...texts: Array<string | null | undefined>): boolean {
    return language === "en" && texts.some((text) => detectSummaryLanguage(text) === "el")
}

/** «Shown in Greek» — says it, so Greek text on an English page does not read as a broken page. English readers only (`isShownInGreek`). */
export function ShownInGreekNote({ className }: { className?: string }) {
    return (
        <span data-shown-in-greek="" className={cn("mt-1 block text-caption font-medium text-muted-foreground", className)}>
            {getTranslations("en").analysis.translationDeferred}
        </span>
    )
}
