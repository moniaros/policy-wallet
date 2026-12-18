import { deriveInsuredNames } from "@/lib/wallet/insured-people"
import { assessRenewalMatch } from "@/lib/wallet/renewal-match"
import { parseDocumentDate, toIsoDateString } from "@/lib/dates/document-date"
import { calendarDaysUntil } from "@/lib/policy-status"

// Only these scalars leave the server. In particular, never send a general
// ACORD diff (which can include names, health history and extraction metadata).
const amounts = {
    sum: "policy.sumInsured", vehicle: "vehicle.insuredValue", excess: "vehicle.deductible",
    marketValue: "vehicle.estimatedMarketValue", rebuildCost: "property.estimatedRebuildCost",
    property: "property.insuredValue", theft: "property.theftCoverageLimit",
}
const flags = {
    legal: "vehicle.legalProtection",
    glass: "vehicle.glassBreakage", roadside: "vehicle.hasRoadsideAssistance", damage: "vehicle.ownVehicleDamage",
    fire: "property.fireCoverageIncluded", flood: "property.floodCoverageIncluded", quake: "property.earthquakeCoverageIncluded",
}
const paths = { ...amounts, ...flags }
export type TermKey = keyof typeof paths
export type ReviewDocument = {
    id: string
    effectiveFrom: Date | null
    uploadedAt: Date
    documentKind: string | null
    extractionCache: unknown
}
function record(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
// Compare private identifiers locally. A missing identifier on only one
// reading needs verification too. Never pass the names to the report.
export function sameSubject(a: ReviewDocument, b: ReviewDocument) {
    function identifiers(doc: ReviewDocument) {
        const data = record(record(record(doc.extractionCache).extraction).acordData)
        const normalized = (v: unknown) =>
            typeof v === "string" ? v.trim().toUpperCase().replace(/\s+/g, " ") : ""
        const vehicle = { ...record(data.motor), ...record(data.vehicle) }
        const home = { ...record(data.home), ...record(data.property) }
        const address = record(home.address)
        const people = deriveInsuredNames(data).map(normalized).sort()
        const listed = Array.isArray(data.insureds) ? data.insureds.length : 0
        return JSON.stringify([
            people,
            listed,
            normalized(vehicle.vin),
            normalized(vehicle.registrationNumber ?? vehicle.licensePlate ?? vehicle.plateNumber).replace(
                /[ -]/g,
                "",
            ),
            normalized(home.address),
            ...["street", "streetNumber", "city", "postalCode"].map((k) => normalized(address[k])),
            normalized(data.lineOfBusiness),
            normalized(record(data.policy).insuredName),
        ])
    }
    return identifiers(a) === identifiers(b)
}
function amount(value: unknown) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null
}
const currencies = new Set(Intl.supportedValuesOf("currency"))
const frequencies = ["annual", "semiannual", "quarterly", "monthly", "one_off"] as const

export function readRenewalTerm(doc: ReviewDocument) {
    const extraction = record(record(doc.extractionCache).extraction)
    const kind = doc.documentKind ?? extraction.documentKind
    if (kind && kind !== "policy_schedule" && kind !== "renewal_notice") return null
    const data = record(extraction.acordData)
    const policy = record(data.policy)
    const premium = record(policy.premium)
    const currency = String(premium.currency ?? extraction.premiumCurrency ?? policy.currency ?? "").trim().toUpperCase()
    const frequency = policy.premiumFrequency ?? premium.frequency ?? extraction.premiumFrequency
    const date = doc.effectiveFrom ?? parseDocumentDate(policy.effectiveDate ?? extraction.startDate)
    const values = {} as Record<TermKey, number | boolean | null>
    for (const key of Object.keys(paths) as TermKey[]) {
        const [section, field] = paths[key].split(".")
        const legacy = section === "vehicle" ? data.motor : section === "property" ? data.home : null
        const value = record(data[section])[field] ?? record(legacy)[field]
        values[key] = key in amounts ? amount(value) : typeof value === "boolean" ? value : null
    }
    return {
        id: doc.id, date: toIsoDateString(date), notice: kind === "renewal_notice",
        // Provider adapters use 0 for missing top-level amounts. Only the
        // per-document envelope retains the distinction between absent and zero.
        premium: amount(premium.amount),
        currency: currencies.has(currency) ? currency : null,
        frequency: frequencies.find(f => f === frequency) ?? null,
        values,
    }
}

export function unreadTerms(documents: ReviewDocument[]) {
    const terms = documents.filter(d => d.documentKind === "policy_schedule" || d.documentKind === "renewal_notice")
    return terms.length < 2 ? [] : terms.filter(d => !record(d.extractionCache).extraction).slice(0, 2)
}

export function compareTerms(documents: ReviewDocument[], storedPolicyNumber?: string | null) {
    const sources = [...documents].sort((a,b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
        .map(readRenewalTerm).filter(d => d !== null)
    // An undated or unread schedule could be the latest term. Never silently
    // skip it, or compare two uploads of the same term as a renewal.
    const dated = sources.filter(d => d.date).sort((a,b) => b.date!.localeCompare(a.date!))
    const after = dated[0] ?? sources[0] ?? null
    const before = dated.find(d => d.date !== after?.date) ?? null
    const ambiguous = sources.length !== dated.length ||
        [after, before].some(term => term && dated.filter(d => d.date === term.date).length > 1)
    const mismatch = Boolean(after && before && !sameSubject(
        documents.find(d=>d.id===after.id)!,documents.find(d=>d.id===before.id)!
    )) || documents.some(d => {
        if (d.id !== after?.id && d.id !== before?.id) return false
        const extraction = record(record(d.extractionCache).extraction)
        const number = extraction.policyNumber ?? record(record(extraction.acordData).policy).policyNumber
        return typeof number === "string" && !assessRenewalMatch({ storedPolicyNumber, extractedPolicyNumber: number }).matches
    })
    const pair = Boolean(after && before && !ambiguous && !mismatch)
    const comparable = pair && after && before && after.currency && before.currency === after.currency &&
        after.frequency && before.frequency === after.frequency
    const delta = comparable && after?.premium != null && before?.premium != null
        ? (Math.round(after.premium * 100) - Math.round(before.premium * 100)) / 100 : null
    const percent = delta !== null && before?.premium ? delta / before.premium : null
    const fields = (Object.keys(paths) as TermKey[]).filter(key =>
        after?.values[key] != null || before?.values[key] != null)
    const missing = fields.filter(key => before?.values[key] == null || after?.values[key] == null)
    const changed = fields.filter(key => pair && !missing.includes(key) &&
        before?.values[key] !== after?.values[key] &&
        (!(key in amounts) || (after?.currency && after.currency === before?.currency)))
    const basisChanges = (["currency", "frequency"] as const).filter(key =>
        pair && before?.[key] && after?.[key] && before[key] !== after[key])
    return { before, after, basisChanges, mismatch, ambiguous, pair, delta, percent, fields, changed, partial: missing.length > 0,
        needsEvidence: delta === null || !fields.length || missing.length > 0,
        hasChanges: basisChanges.length > 0 || changed.length > 0 || (delta !== null && delta !== 0) }
}

export function reviewWindow(date: Date | null, now: Date) {
    if (!date) return "unknown"
    const days = calendarDaysUntil(date, now)
    return days < 0 ? "past" : days <= 60 ? "due" : "later"
}
