import { readRenewalTerm, type ReviewDocument } from "@/lib/agent/renewal-review"
import { parseDocumentDate, toIsoDateString } from "@/lib/dates/document-date"
import { assessRenewalMatch } from "./renewal-match"

type Document = ReviewDocument & { effectiveTo?: Date | null; validationStatus?: string | null; supersededById?: string | null }

function historyRow(doc: Document, storedPolicyNumber?: string | null) {
    if (doc.supersededById || (doc.validationStatus && doc.validationStatus !== "validated")) return null
    const term = readRenewalTerm(doc)
    if (!term) return null
    const extraction = (doc.extractionCache as { extraction?: {
        policyNumber?: unknown; endDate?: unknown
        acordData?: { policy?: { policyNumber?: unknown; expirationDate?: unknown } }
    } } | null)?.extraction
    const policy = extraction?.acordData?.policy
    const numbers = [extraction?.policyNumber, policy?.policyNumber].filter(n => n != null)
    // An attachment alone is not proof of identity. Never compare a different
    // policy, even when the document was manually placed in the same folder.
    if (!numbers.length || !numbers.every(number => {
        if (typeof number !== "string") return false
        const match = assessRenewalMatch({ storedPolicyNumber, extractedPolicyNumber: number })
        return match.matches && !("reason" in match)
    })) return undefined
    const end = toIsoDateString(parseDocumentDate(doc.effectiveTo ?? policy?.expirationDate ?? extraction?.endDate))
    if (!term.date || !end || end <= term.date || !term.currency || !term.premium || Math.round(term.premium * 100) < 1) return undefined
    return { id: term.id, date: term.date, end, amount: term.premium, currency: term.currency,
        frequency: term.frequency, notice: term.notice }
}

type Entry = NonNullable<ReturnType<typeof historyRow>>
export type PremiumHistory = { entries: Entry[]; change: { amount: number; percent: number } | null; incomplete: boolean }

// Compare identity evidence on the server without passing names or asset identifiers to the browser.
function sameSubject(a:Document,b:Document) {
    function identifiers(doc:Document) {
        const data=(doc.extractionCache as {extraction?:{acordData?:Record<string,Record<string,unknown>>}})?.extraction?.acordData
        const vehicle=data?.vehicle??data?.motor
        return [data?.insured?.name,vehicle?.vin,vehicle?.registrationNumber,vehicle?.licensePlate,data?.property?.address,data?.policy?.insuredName]
            .map(v=>typeof v==="string"?v.trim().toUpperCase().replace(/\s+/g," "):"")
    }
    const other=identifiers(b)
    return identifiers(a).every((v,i)=>!v||!other[i]||v===other[i])
}

export function premiumHistory(documents: Document[], policyNumber?: string | null): PremiumHistory {
    const sources = documents.map(doc => historyRow(doc, policyNumber)).filter(r => r !== null)
    const dated = sources.filter(r => r !== undefined).sort((a, b) => b.date.localeCompare(a.date))
    // Suppress conflicting uploads, and never jump over an unknown term to show a change.
    const entries = dated.filter((entry, i) => entry.date !== dated[i-1]?.date && entry.date !== dated[i+1]?.date)
    const incomplete = entries.length !== sources.length
    const [latest, prior] = entries
    const days = (term: Entry) => (Date.parse(term.end) - Date.parse(term.date)) / 86400000
    let change = null
    if (!incomplete && prior && !prior.notice && latest.currency === prior.currency &&
        latest.frequency && prior.frequency === latest.frequency &&
        Math.abs(days(latest) - days(prior)) <= 1 && (Date.parse(latest.date) - Date.parse(prior.end)) <= 86400000 &&
        latest.date >= prior.end && sameSubject(documents.find(d=>d.id===latest.id)!,documents.find(d=>d.id===prior.id)!)) {
        const cents = Math.round(latest.amount * 100) - Math.round(prior.amount * 100)
        change = { amount: cents / 100, percent: Math.abs(cents / Math.round(prior.amount * 100)) }
    }
    return { entries, change, incomplete }
}
