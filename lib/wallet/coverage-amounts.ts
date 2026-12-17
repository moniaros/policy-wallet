import { formatCoverageAmount, formatExtractedAmount } from "@/lib/i18n/amount-format"
import { formatNumber } from "@/lib/i18n/format"
import type { getTranslations } from "@/lib/i18n"
import type { CoverageTerm } from "./coverage-terms"

/** Use one interpretation for the term sheet and the portfolio summary. */
export function coverageAmounts(
    language: "el" | "en",
    copy: ReturnType<typeof getTranslations>["coverageDetails"],
    documentCurrency?: string | null,
) {
    const basisLabel = (basis: string): string => {
        const map: Record<string, string> = {
            per_claim: copy.limitsBasisPerClaim,
            per_event: copy.limitsBasisPerEvent,
            per_person: copy.limitsBasisPerPerson,
            per_item: copy.limitsBasisPerItem,
            per_location: copy.limitsBasisPerLocation,
            per_period_aggregate: copy.limitsBasisAggregate,
            daily: copy.limitsBasisDaily,
            monthly: copy.limitsBasisMonthly,
            annual: copy.limitsBasisAnnual,
        }
        return map[basis] ?? basis
    }

    // Currency is read from the document rather than assumed: the corpus holds a
    // crew benefit table written in USD, and rendering it with a euro sign would
    // overstate the cover by roughly a tenth while looking authoritative.
    const amount = (value: number | undefined, currency: string | undefined) =>
        typeof value === "number"
            ? formatCoverageAmount(value, language, currency ?? documentCurrency)
            : null

    const readableBasis = (row: { basis: string; appliesTo?: string }) =>
        [basisLabel(row.basis), row.appliesTo].filter(Boolean).join(" — ")

    const deductibleValue = (deductible: NonNullable<CoverageTerm["deductibles"]>[number]) =>
        [
            amount(deductible.amount, deductible.currency),
            typeof deductible.percent === "number"
                ? `${formatNumber(deductible.percent, language, { maximumFractionDigits: 6 })}% ${deductible.percentOf ?? ""}`.trim()
                : null,
            typeof deductible.minimum === "number" ? `${copy.deductibleMinimum} ${amount(deductible.minimum, deductible.currency)}` : null,
            typeof deductible.maximum === "number" ? `${copy.deductibleMaximum} ${amount(deductible.maximum, deductible.currency)}` : null,
        ].filter(Boolean).join(" · ") || "—"

    const limitValue = (limit: NonNullable<CoverageTerm["limits"]>[number]) =>
        limit.unlimited ? copy.limitUnlimited : amount(limit.amount, limit.currency) ?? "—"

    const summarize = (term: CoverageTerm) => ({
        limit: Array.isArray(term.limits) && term.limits.length
            ? term.limits.filter(Boolean).map(row => [readableBasis(row), limitValue(row)].filter(Boolean).join(" · ")).join(" / ")
            : formatExtractedAmount(term.limit, language, documentCurrency),
        deductible: Array.isArray(term.deductibles) && term.deductibles.length
            ? term.deductibles.filter(Boolean).map(row => [readableBasis(row), deductibleValue(row)].filter(Boolean).join(" · ")).join(" / ")
            : formatExtractedAmount(term.deductible, language, documentCurrency),
    })
    return { basisLabel, limitValue, deductibleValue, summarize }
}
