import { parseDocumentDate } from "@/lib/dates/document-date"
import { normalizeDocumentText } from "@/lib/ingestion/normalize-text"
import type { LocalDocumentText } from "@/lib/ingestion/types"
import { reconcileSchedulePremium } from "@/lib/services/ai/schedule-premium"

// Suggestions only. A single unambiguous schedule can save typing even when
// the provider returned no fields. The owner must supply the issuer and save.
export function scheduleDraft(local: LocalDocumentText | null) {
    if (!local || local.requiresVision || local.pageCount !== local.sampledPages) return null
    const text = normalizeDocumentText(local.pages.join(" "))
    const ids = [...text.matchAll(/(?:αριθμοσ ασφαλιστηριου|policy number)\s*:?\s*(\d{5,14}(?:\/\d{1,4})?)(?=\s|$)/g)]
    const terms = [...text.matchAll(/περιοδοσ ασφαλισησ\s*:?\s*(\d{2}[./-]\d{2}[./-]\d{4})\s*[-–—]\s*(\d{2}[./-]\d{2}[./-]\d{4})(?!\d)/g)]
    if (ids.length !== 1 || terms.length !== 1) return null
    const startDate = parseDocumentDate(terms[0][1])
    const endDate = parseDocumentDate(terms[0][2])
    if (!startDate || !endDate || endDate <= startDate) return null
    const policyNumber = ids[0][1]
    const { premiumAmount, premiumCurrency } = reconcileSchedulePremium({
        documentKind: "policy_schedule", policyNumber,
        startDate: startDate.toISOString().slice(0, 10),
        endDate: endDate.toISOString().slice(0, 10),
        premiumAmount: undefined as number | undefined,
        premiumCurrency: undefined as string | undefined,
    }, local)
    return { policyNumber, startDate, endDate, premiumAmount, premiumCurrency }
}
