import { compareTerms, type ReviewDocument } from "@/lib/agent/renewal-review"

export type PolicyholderComparison = ReturnType<typeof compareTerms>

/** Both viewers receive the same limited evidence. Do not send an arbitrary
 * extraction diff to the browser. It can contain private notes and medical data.
 * Legacy documents may only have a kind on their cached extraction. */
export function differentialFromDocuments(
    docs: ReviewDocument[],
    policyNumber?: string | null
): PolicyholderComparison | null {
    const read = docs.filter(doc => {
        const extraction = (doc.extractionCache as { extraction?: { acordData?: unknown; documentKind?: string } } | null)?.extraction
        const kind = doc.documentKind ?? extraction?.documentKind
        return (!kind || kind === "policy_schedule" || kind === "renewal_notice") &&
            extraction?.acordData && typeof extraction.acordData === "object" && !Array.isArray(extraction.acordData)
    })
    return read.length >= 2 ? compareTerms(read, policyNumber) : null
}
