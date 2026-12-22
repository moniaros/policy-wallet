import { deriveClaimDeadlines, extractPolicySections, pickLang } from "@/lib/wallet/policy-detail"
import { extractedField } from "@/lib/wallet/unreadable-value"

/**
 * The reporting deadlines a policy states, ready to read out: one sentence each and,
 * only when the sentence does not already carry it, the time limit on its own
 * («8 εργάσιμες ημέρες»). An unreadable value is dropped; an empty list means none is
 * recorded, never that there is no deadline.
 */
export interface ClaimDeadline {
    text: string
    limit: string | null
}

const readable = (value: unknown) => extractedField(typeof value === "string" ? value : null).value

/**
 * «Δήλωση εντός 8 εργάσιμων ημερών» under a bold «8 εργάσιμες ημέρες» says it twice, and
 * the limit is in the document's language: an English reader got the repeat in Greek.
 * Greek inflects the unit, so the repeat is recognised by its figure.
 */
function states(text: string, limit: string): boolean {
    const figure = limit.match(/\d+/)?.[0]
    return text.includes(limit) || (figure !== undefined && new RegExp(`(^|\\D)${figure}(\\D|$)`).test(text))
}

export function claimDeadlines(acordData: unknown, language: "el" | "en"): ClaimDeadline[] {
    const seen = new Set<string>()
    return deriveClaimDeadlines(extractPolicySections(acordData).notableConditions).flatMap((condition) => {
        const text = readable(pickLang(condition.summary, language))
        const stated = readable(condition.deadline) ?? readable(condition.value)
        const line = text ?? stated
        if (!line) return []
        const limit = stated && !states(line, stated) ? stated : null
        // «Δήλωση ζημιάς» can stand over two limits, three days for theft and eight for damage.
        const key = JSON.stringify([line, limit])
        if (seen.has(key) || (limit === null && seen.has(line))) return []
        seen.add(key).add(line)
        return [{ text: line, limit }]
    })
}

/** One line for a card. */
export function claimDeadlineLine({ text, limit }: ClaimDeadline): string {
    return limit ? `${limit}: ${text}` : text
}
