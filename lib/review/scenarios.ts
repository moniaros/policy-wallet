import { coverageTerms, isOutsideCover } from "@/lib/wallet/coverage-terms"
import { coverageAmounts } from "@/lib/wallet/coverage-amounts"
import { getTranslations } from "@/lib/i18n"
import { pickLang } from "@/lib/wallet/policy-detail"
import type { ExtractionSources } from "@/lib/services/ai/extraction-citations"
const patterns = {
    glassCase: /glass|windscreen|windshield|κρυσταλλ|παρμπριζ/,
    waterCase: /flood|inundation|water damage|πλημμυρ|υδατ|διαρρο/,
    childCase: /travel|abroad|worldwide|child|depend[ae]nt|ταξιδ|εξωτερικ|τεκν|παιδ|εξαρτωμ/,
    clinicCase: /hospital|clinic|inpatient|νοσηλ|νοσοκομ|κλινικ/,
    payCase: /./,
    docsCase: /claim|αποζημιω|αναγγελι/,
}
export type Scenario = keyof typeof patterns
export const scenarios = Object.keys(patterns) as Scenario[]
export function explore(value: unknown, lang: "el" | "en", k: Scenario) {
    const data = value as {
        policy?: { currency?: string }
        coverages?: unknown[]
        extraction?: { documentId?: string; sources?: ExtractionSources }
    } | null
    const terms = coverageTerms(value)
    const { summarize } = coverageAmounts(lang, getTranslations(lang).coverageDetails, data?.policy?.currency)
    const rows = [...terms.covered, ...terms.outside].flatMap((term) => {
        const text = [term.name, term.description, pickLang(term.explanation, lang)]
            .join(" ")
            .normalize("NFD")
            .replace(/\p{M}/gu, "")
            .toLowerCase()
        if (!patterns[k].test(text)) return []
        // Related wording is useful context but cannot answer a compound question on its own.
        const partial =
            k === "childCase"
                ? !(
                      /child|depend[ae]nt|τεκν|παιδ|εξαρτωμ/.test(text) &&
                      /abroad|worldwide|international|εξωτερικ|παγκοσμ/.test(text)
                  )
                : k === "clinicCase"
                  ? !/private|ιδιωτικ/.test(text)
                  : k === "waterCase"
                    ? !/flood|inundation|πλημμυρ/.test(text)
                    : k === "glassCase"
                      ? !/windscreen|windshield|παρμπριζ/.test(text)
                      : false
        const i = Array.isArray(data?.coverages) ? data.coverages.indexOf(term) : -1
        const src = data?.extraction?.sources?.["acordData.coverages." + i]
        return [
            {
                name: term.name,
                partial,
                status:
                    partial && !isOutsideCover(term)
                        ? ("unknown" as const)
                        : isOutsideCover(term)
                          ? ("out" as const)
                          : term.status === "included" || term.status === "optional_taken"
                            ? ("in" as const)
                            : ("unknown" as const),
                explanation: pickLang(term.explanation, lang),
                ...summarize(term),
                source: src?.verified === true ? src : null,
            },
        ]
    })
    return { rows, exclusions: terms.exclusions, source: data?.extraction?.documentId }
}
