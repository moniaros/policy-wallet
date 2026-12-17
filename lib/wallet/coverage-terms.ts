import type { AcordData } from "@/types/domain"

export type CoverageTerm = NonNullable<AcordData["coverages"]>[number]

/** A benefit can be described and priced without being part of the contract. */
export function isOutsideCover(term: { status?: unknown }) {
    return term.status === "excluded" || term.status === "optional_not_taken"
}

export function coverageTerms(data: unknown) {
    const source = data as Partial<AcordData> | undefined
    const terms = Array.isArray(source?.coverages)
        ? source.coverages.filter(term => typeof term?.name === "string" && term.name.trim())
        : []
    const outside = terms.filter(isOutsideCover)
    const covered = terms.filter(term => !isOutsideCover(term))
    const exclusions = Array.isArray(source?.exclusions)
        ? source.exclusions.flatMap(text => typeof text === "string" && text.trim() ? [text.trim()] : [])
        : []
    const names = new Set(outside.map(term => term.name.trim()))
    // Optional covers declined by the buyer are separate from contractual exclusions.
    return {
        covered,
        outside,
        otherExclusions: exclusions.filter(text => !names.has(text)),
        exclusions: [...new Set([...exclusions, ...outside.filter(t => t.status === "excluded").map(t => t.name.trim())])],
    }
}
