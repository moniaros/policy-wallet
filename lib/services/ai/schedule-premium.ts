import { normalizeDocumentText } from '@/lib/ingestion/normalize-text'
import { sanitizeExtractionSources } from './extraction-citations'
import type { LocalDocumentText } from '@/lib/ingestion/types'

interface Schedule {
    policyNumber?: string
    documentKind?: string
    premiumAmount?: number
    premiumCurrency?: string
    startDate?: string
    endDate?: string
    acordData?: unknown
    extractionSources?: unknown
    extractionConfidence?: { overall: number; requiresReview: boolean; fields: Record<string, number> }
}

function parseAmount(value: string) {
    return Number(value.replace(/\./g, '').replace(',', '.'))
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Enrichment otherwise falls back to the provider's duplicate amount.
function withoutNestedPremium(acord: unknown) {
    if (!isRecord(acord) || !isRecord(acord.policy) || !isRecord(acord.policy.premium)) return acord
    return { ...acord, policy: { ...acord.policy, premium: { ...acord.policy.premium, amount: null } } }
}

/** Only recover a missing gross total when the same numbered contract and period
 * appear in the opening schedule. A model disagreement always needs review. */
export function reconcileSchedulePremium<T extends Schedule>(input: T, local?: LocalDocumentText): T {
    if (!local || input.documentKind !== 'policy_schedule' || !input.policyNumber) return input
    const pages = local.pages.slice(0, 12)
    const text = normalizeDocumentText(pages.join(' '))

    // This health schedule labels a subtotal as the total of an installment,
    // then explicitly says insurance tax will be added. Never quote that
    // subtotal as the final cost, even if the provider was highly confident.
    const net = text.match(/συνολικο ασφαλιστρο δοσησ\s*:?\s*([\d.]+,\d{2})\s*€\s*το παραπανω καθαρο ασφαλιστρο επιβαρυνεται με το φορο ασφαλιστρων/)
    if (net && parseAmount(net[1]) === input.premiumAmount) {
        const sources = sanitizeExtractionSources(input.extractionSources)
        if (sources) delete sources.premiumAmount
        const fields = { ...input.extractionConfidence?.fields }
        delete fields.premiumAmount
        return {
            ...input,
            premiumAmount: undefined,
            acordData: withoutNestedPremium(input.acordData),
            extractionSources: sources ?? undefined,
            extractionConfidence: { overall: input.extractionConfidence?.overall ?? 65, requiresReview: true, fields },
        }
    }

    const id = input.policyNumber.trim()
    if (!/^\d{5,14}(?:\/\d{1,4})?$/.test(id)) return input
    const ids = [...text.matchAll(/(?:αριθμοσ ασφαλιστηριου|συμβολαιο|policy number)\s*:?\s*(\d{5,14}(?:\/\d{1,4})?)(?![\d/])/g)]
    if (!ids.length || ids.some(m => m[1] !== id)) return input
    const periods = [...text.matchAll(/(?:περιοδοσ ασφαλισησ|εναρξη)\s*:?\s*(\d{2}[./-]\d{2}[./-]\d{4})(?:\s*[-–]?\s*|.{0,30}?ληξη\s*:?\s*)(\d{2}[./-]\d{2}[./-]\d{4})/g)]
    const iso = (s: string) => s.split(/[./-]/).reverse().join('-')
    if (!periods.length || periods.some(m => iso(m[1]) !== input.startDate || iso(m[2]) !== input.endDate)) return input

    // Use the amount's own currency or the explicitly labelled currency of
    // the same premium table. Greek capital epsilon can look like Latin E.
    const totals = pages.flatMap((page, index) => {
        const matches = page.matchAll(/Ολικ[αά] Ασ[φϕ][αά]λιστρα(?:\s*\/\s*Overall Premium)?\s*:?\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})(?:\s*(€|ΕΥΡΩ|[ΕE]UR|USD|GBP|CHF))?(?=\s|$)/giu)
        return Array.from(matches, m => {
            const prefix = normalizeDocumentText(page.slice(Math.max(0, m.index - 200), m.index))
            const header = prefix.match(/νομισμα\s*:\s*\(([εe]ur|usd|gbp|chf)\) καθαρα ασφαλιστρα/)
            const code = (raw?: string) => raw?.toUpperCase().replace(/^(€|ΕΥΡΩ|ΕUR)$/, 'EUR')
            const table = code(header?.[1])
            const explicit = code(m[2])
            return {
                page: index + 1,
                snippet: m[0],
                amount: parseAmount(m[1]),
                currency: explicit && table && explicit !== table ? undefined : explicit ?? table,
            }
        })
    })
    if (totals.length !== 1 || (text.match(/ολικα ασφαλιστρα|συνολο ολικων ασφαλιστρων/g) ?? []).length !== 1) return input
    const [total] = totals
    const { currency } = total
    if (!currency || !Number.isFinite(total.amount) || total.amount <= 0) return input
    const review = {
        overall: input.extractionConfidence?.overall ?? 65,
        requiresReview: true,
        fields: { ...input.extractionConfidence?.fields, premiumAmount: 60 },
    }
    if ((input.premiumCurrency && input.premiumCurrency !== currency) ||
        (input.premiumAmount != null && input.premiumAmount !== total.amount)) {
        return { ...input, extractionConfidence: review }
    }
    if (input.premiumAmount != null && input.premiumCurrency) return input
    return {
        ...input, premiumAmount: total.amount, premiumCurrency: currency,
        extractionConfidence: review,
        extractionSources: { ...sanitizeExtractionSources(input.extractionSources),
            premiumAmount: { page: total.page, snippet: total.snippet } },
    }
}
