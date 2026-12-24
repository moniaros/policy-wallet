import { branchLabel } from "@/lib/insurance/taxonomy"
import type { Language } from "@/lib/i18n"
import { resolveGapContent } from "@/lib/wallet/gap-report"

/**
 * What an opportunity is called on every agent surface, in the reader's
 * language. The definition's own `title` column holds one language, so a Greek
 * advisor met English headings and the fallbacks «General Opportunity» and
 * «Coverage Gap» named nothing. Without a finding behind it, an opportunity
 * comes from the book scan and is about a line of business.
 */
export function opportunityTitle(
    gapSlug: string | null | undefined,
    lineOfBusiness: string | null | undefined,
    language: Language,
): string {
    if (gapSlug) {
        const content = resolveGapContent(gapSlug, { lineOfBusiness })
        return language === "el" ? content.titleEl : content.titleEn
    }
    const line = lineOfBusiness ? branchLabel(lineOfBusiness, language) : null
    // Every place that shows it is already headed «Ευκαιρίες», so the line stands alone.
    return line ?? (language === "el" ? "Ευκαιρία" : "Opportunity")
}
