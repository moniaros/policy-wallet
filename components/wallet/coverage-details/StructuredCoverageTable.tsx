"use client"

import { coverageAmounts } from "@/lib/wallet/coverage-amounts"
import { formatExtractedAmount } from "@/lib/i18n/amount-format"
import { formatNumber } from "@/lib/i18n/format"
import { getTranslations } from "@/lib/i18n"
import type { AcordData } from "@/types/domain"

/**
 * Coverages with their structured limits and deductibles — for every line.
 *
 * Deliberately branch-agnostic. The five hand-written panels
 * (health/motor/home/life/pet) answer questions specific to an insured object;
 * this answers the question every policy shares — how much, on what basis, and
 * what you carry first — and it renders for lines that have no typed panel at
 * all, which until now showed nothing.
 *
 * Renders only what the document stated. A coverage with no structured limits
 * falls back to the v2 free-text string; a coverage with neither shows its name
 * alone rather than an invented number.
 */

type Coverage = NonNullable<AcordData["coverages"]>[number]

interface Props {
    acordData: Pick<AcordData, "coverages" | "policy" | "deductibleResolution">
    includeText?: boolean
    language: "el" | "en"
}

export function StructuredCoverageTable({ acordData, language, includeText }: Props) {
    const copy = getTranslations(language).coverageDetails
    const coverages = acordData.coverages ?? []
    if (coverages.length === 0) return null

    const hasStructure = coverages.some(
        (coverage) => (coverage.limits?.length ?? 0) > 0 || (coverage.deductibles?.length ?? 0) > 0
    )
    // With no structured amounts anywhere, the existing free-text coverage list
    // already says everything this table would. Rendering an empty grid beside
    // it would be noise.
    if (!hasStructure && !includeText) return null

    const { basisLabel, limitValue, deductibleValue } = coverageAmounts(language, copy, acordData.policy?.currency)
    const statusLabel = (status: Coverage["status"]): string | null => {
        switch (status) {
            case "included":
                return copy.coverageStatusIncluded
            case "optional_taken":
                return copy.coverageStatusOptionalTaken
            case "optional_not_taken":
                return copy.coverageStatusOptionalNotTaken
            case "excluded":
                return copy.coverageStatusExcluded
            default:
                return null
        }
    }

    return (
        <section className="pw-card pw-pad space-y-4">
            <h3 className="text-caption font-semibold text-muted-foreground">{hasStructure ? copy.limitsTitle : copy.structuredCoverages}</h3>

            <ul className="space-y-4">
                {coverages.map((coverage, index) => {
                    const limits = Array.isArray(coverage.limits) ? coverage.limits.filter(Boolean) : []
                    const deductibles = Array.isArray(coverage.deductibles) ? coverage.deductibles.filter(Boolean) : []
                    const status = statusLabel(coverage.status)
                    return (
                        <li
                            key={`${coverage.name}-${index}`}
                            className="min-w-0 space-y-1 [overflow-wrap:anywhere]"
                        >
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                <span className="text-sm font-semibold text-foreground">{coverage.name}</span>
                                {status ? <span className="pw-pill max-w-full whitespace-normal text-xs">{status}</span> : null}
                            </div>

                            {coverage.description && <p className="text-sm text-muted-foreground">{coverage.description}</p>}
                            {coverage.explanation?.[language] && coverage.explanation[language] !== coverage.description && (
                                <p className="text-sm text-muted-foreground">{coverage.explanation[language]}</p>
                            )}
                            {limits.length > 0 ? (
                                <dl className="mt-2 grid gap-1">
                                    {limits.map((limit, limitIndex) => (
                                        <div key={limitIndex} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                                            <dt className="text-neutral-600 dark:text-neutral-400">
                                                {limit.appliesTo || basisLabel(limit.basis)}
                                            </dt>
                                            <dd className="font-medium text-foreground tabular-nums">
                                                {limitValue(limit)}
                                                {limit.appliesTo ? (
                                                    <span className="ml-1 text-xs font-normal text-neutral-600 dark:text-neutral-400">
                                                        {basisLabel(limit.basis)}
                                                    </span>
                                                ) : null}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : coverage.limit ? (
                                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{copy.limit}: {formatExtractedAmount(coverage.limit, language, acordData.policy?.currency)}</p>
                            ) : null}

                            {deductibles.length > 0 ? (
                                <dl className="mt-2 grid gap-1 border-t border-neutral-200 dark:border-neutral-800 pt-2">
                                    {deductibles.map((deductible, deductibleIndex) => (
                                        <div key={deductibleIndex} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                                            <dt className="text-neutral-600 dark:text-neutral-400">
                                                {copy.deductibleLabel} {basisLabel(deductible.basis)}
                                                {deductible.appliesTo ? ` — ${deductible.appliesTo}` : ""}
                                            </dt>
                                            <dd className="font-medium text-foreground tabular-nums">
                                                {deductibleValue(deductible)}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : coverage.deductible ? (
                                <p className="text-sm text-muted-foreground">{copy.deductible}: {formatExtractedAmount(coverage.deductible, language, acordData.policy?.currency)}</p>
                            ) : null}

                            {typeof coverage.coinsurancePercent === "number" ? (
                                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                                    {copy.coinsuranceLabel}: {formatNumber(coverage.coinsurancePercent, language, { maximumFractionDigits: 6 })}%
                                </p>
                            ) : null}

                            {typeof coverage.waitingPeriodDays === "number" ? (
                                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                                    {copy.waitingPeriodLabel}: {coverage.waitingPeriodDays} {copy.waitingPeriodDays}
                                </p>
                            ) : null}
                        </li>
                    )
                })}
            </ul>

            {acordData.deductibleResolution === "largest_applies" ? (
                <p className="text-xs text-neutral-600 dark:text-neutral-400">{copy.deductibleLargestApplies}</p>
            ) : acordData.deductibleResolution === "cumulative" ? (
                <p className="text-xs text-neutral-600 dark:text-neutral-400">{copy.deductibleCumulative}</p>
            ) : null}
        </section>
    )
}
