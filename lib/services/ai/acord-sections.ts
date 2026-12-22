/**
 * Which part of the ACORD shape a call needs — so no call carries the rest.
 *
 * `AcordDataSchema` is one object with a section per line of business
 * (`vehicle`, `property`, `health`, …) and arrays every line shares
 * (`coverages`, `conditions`, `finePrintClauses`, …). Three calls used to carry
 * all of it whatever the policy was (platform-costs-2026-11-25 B5):
 *
 *   • EXTRACTION showed the model every branch section's schema (~10.9k
 *     characters of JSON schema) and then told it to leave all but one empty.
 *     With a line-of-business hint the prompt now shows the hinted family's
 *     sections only — `scopedAcordDataSchema`. The output is still validated
 *     against the FULL schema, so a section the model fills anyway is kept.
 *   • GAP and CLARITY asked for a full `acordData` back (~25.5k characters of
 *     schema per call). Gap prose needs none (B3); clarity contributes exactly
 *     two arrays to the stored record (`CLARITY_ACORD_KEYS`) and is now asked
 *     for those two only, and persistence takes only those two from it.
 *   • GAP and CLARITY CONTEXT sent the whole extraction JSON, envelope
 *     included — confidence maps, per-field citations, the policyholder's
 *     name, e-mail, phone and ΑΦΜ. `acordContextFor` sends the detected
 *     family's sections and the cross-branch arrays, without the names of the
 *     people in them. Q&A goes through it too.
 *
 * The section map is a CLASSIFICATION of every top-level key of
 * AcordDataSchema, and `tests/unit/acord-sections.test.ts` enumerates the
 * schema's keys and fails on one that is not classified — a new section cannot
 * silently fall out of every scoped schema. It also checks that every authored
 * gap rule reads only sections its own branch's scoped schema contains.
 */
import { z } from "zod"

import { AcordDataSchema } from "@/lib/schemas/acord-data"
import { BRANCH_FAMILIES, branchFamilyOf, type BranchFamily } from "@/lib/ingestion/types"
import { normalizeBranch } from "@/lib/insurance/taxonomy"

export type AcordSectionKey = keyof typeof AcordDataSchema.shape

/** Bookkeeping the model never needs to see in context. */
export const ACORD_META_KEYS = ["_version"] as const satisfies readonly AcordSectionKey[]

/** Shared by every line: always in a scoped schema, always in context. */
export const ACORD_CROSS_BRANCH_KEYS = [
    "policy",
    "beneficiaries",
    "coverages",
    "deductibleResolution",
    "exclusions",
    "conditions",
    "insuredItems",
    "insuredPersons",
    "namedClauses",
    "territorialScope",
    "termBasis",
    "transit",
    "finePrintClauses",
    "benefitContract",
    "perksAndBenefits",
    "notableConditions",
] as const satisfies readonly AcordSectionKey[]

/**
 * The sections each branch FAMILY (the document gate's families,
 * lib/ingestion/types.ts) fills. The legacy aliases (`motor`, `home`, `life`)
 * stay with their family: a hinted extraction must see exactly what it saw
 * before for its own line, and nothing else.
 */
export const ACORD_BRANCH_SECTIONS = {
    motor: ["vehicle", "motor"],
    home: ["property", "home"],
    health: ["health"],
    life: ["lifeAndInvestment", "life"],
    marine: ["marineVessel"],
    business: ["professionalLiability"],
    travel: ["travel"],
    pet: ["pet"],
} as const satisfies Record<BranchFamily, readonly AcordSectionKey[]>

const ALL_BRANCH_SECTIONS: readonly AcordSectionKey[] = BRANCH_FAMILIES.flatMap((family) => ACORD_BRANCH_SECTIONS[family])

/**
 * The family a line of business belongs to, from any spelling the product
 * stores (`normalizeBranch` handles legacy and Greek forms). Null for `other`
 * or a line the gate's families do not place — and null means "do not scope".
 */
export function acordFamilyOf(lineOfBusiness: string | null | undefined): BranchFamily | null {
    if (!lineOfBusiness) return null
    const branch = normalizeBranch(lineOfBusiness)
    return branchFamilyOf(branch.id) ?? branchFamilyOf(branch.parentId ?? null)
}

/**
 * The ACORD schema to SHOW the extraction model for a hinted line: the shared
 * arrays plus the hinted family's sections. No hint, or a hint no family
 * places, gets the full schema — exactly what every extraction saw before.
 */
export function scopedAcordDataSchema(lineOfBusinessHint?: string | null) {
    const family = acordFamilyOf(lineOfBusinessHint)
    if (!family) return AcordDataSchema
    const shape = AcordDataSchema.shape
    const branchSections = new Set<AcordSectionKey>(ALL_BRANCH_SECTIONS)
    // The shared keys first, in schema order, and the family's sections LAST
    // (B11): everything before them is then byte-identical for every hinted
    // extraction whatever its line, so Gemini's implicit cache can serve it.
    const shared = (Object.keys(shape) as AcordSectionKey[]).filter((key) => !branchSections.has(key))
    const ordered = [...shared, ...ACORD_BRANCH_SECTIONS[family]]
    return z.object(Object.fromEntries(ordered.map((key) => [key, shape[key]])) as Partial<typeof shape>)
}

/**
 * Did a SCOPED extraction come back for the family it was scoped to?
 *
 * A wrong hint means the model was never shown the schema of the line it
 * actually read, so the result may lack that line's section. It is still used
 * for this run (the stored line of business is corrected from it), but it must
 * not be CACHED — a cached copy would be reused, without the section, by every
 * later re-analysis. An unscoped extraction, or one that NAMES a line no
 * family places, covers what it was asked for; a scoped one that names no line
 * does not.
 */
export function extractionCoversItsScope(extraction: {
    lineOfBusiness?: string | null
    acordSchemaScope?: BranchFamily | null
}): boolean {
    const scope = extraction.acordSchemaScope
    if (!scope) return true
    // A BLANK line proves nothing: the model may have read another family's
    // document and said nothing, and a cached copy would then be reused —
    // without that family's section — by every later run (review of #422, L-1).
    // A NAMED line that no family places has no branch section to lose.
    const line = typeof extraction.lineOfBusiness === "string" ? extraction.lineOfBusiness.trim() : ""
    if (!line) return false
    const detected = acordFamilyOf(line)
    return detected === null || detected === scope
}

/**
 * Where a kept section still names a person. No prompt needs who somebody is;
 * what cover turns on is their relationship, their share and how many they are,
 * and those stay. (`lifeAndInvestment.beneficiaries` and its legacy alias are
 * lists of bare names; the count and the relationships are separate fields.)
 */
const PERSON_FIELDS: ReadonlyArray<{ section: string; list?: string; fields: readonly string[] }> = [
    { section: "beneficiaries", fields: ["name"] },
    { section: "vehicle", list: "namedDrivers", fields: ["name", "licenseNumber"] },
    { section: "motor", list: "namedDrivers", fields: ["name", "licenseNumber"] },
    { section: "lifeAndInvestment", fields: ["beneficiaries"] },
    { section: "life", fields: ["beneficiaries"] },
    { section: "benefitContract", fields: ["insuredName"] },
]

function omitFields(value: unknown, fields: readonly string[]): unknown {
    if (Array.isArray(value)) return value.map((item) => omitFields(item, fields))
    if (!value || typeof value !== "object") return value
    return Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)))
}

/** `context` without the people's names; the stored record is not touched. */
function withoutPersonNames(context: Record<string, unknown>): Record<string, unknown> {
    const out = { ...context }
    for (const { section, list, fields } of PERSON_FIELDS) {
        const value = out[section]
        if (!value || typeof value !== "object") continue
        if (!list) out[section] = omitFields(value, fields)
        else if (list in value) out[section] = { ...value, [list]: omitFields((value as Record<string, unknown>)[list], fields) }
    }
    return out
}

/**
 * The acordData a gap, clarity or Q&A prompt needs as context: the cross-branch
 * arrays and the sections of the families named. Everything else — other
 * lines' sections, the envelope the enrichment adds (`extraction`,
 * `policyholder`, `insured`, …), and the names in PERSON_FIELDS — stays out.
 * When no family can be placed, every branch section is kept (never guess which
 * one matters).
 */
export function acordContextFor(acordData: unknown, linesOfBusiness: ReadonlyArray<string | null | undefined>): Record<string, unknown> {
    if (!acordData || typeof acordData !== "object" || Array.isArray(acordData)) return {}
    const families = [...new Set(linesOfBusiness.map(acordFamilyOf).filter((f): f is BranchFamily => f !== null))]
    const sections: readonly AcordSectionKey[] = families.length > 0 ? families.flatMap((f) => ACORD_BRANCH_SECTIONS[f]) : ALL_BRANCH_SECTIONS
    const keep = new Set<string>([...ACORD_CROSS_BRANCH_KEYS, ...sections])
    const source = acordData as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(source)) {
        if (keep.has(key) && source[key] !== undefined && source[key] !== null) out[key] = source[key]
    }
    return withoutPersonNames(out)
}

// ── Clarity's contribution ───────────────────────────────────────────

/**
 * The only acordData the clarity step contributes to the stored record.
 *
 * Persistence merged clarity's WHOLE acordData over the extraction's with a
 * shallow spread, so a clarity answer that happened to include `vehicle` or
 * `property` replaced the extraction's section — and the gap rules read those
 * sections. Its `perksAndBenefits` was always overwritten by the extraction's.
 * What survived and was rendered is these two arrays (ExclusionsCard, the
 * policy detail and review screens).
 */
export const CLARITY_ACORD_KEYS = ["finePrintClauses", "notableConditions"] as const satisfies readonly AcordSectionKey[]

export const ClarityAcordDataSchema = z.object({
    finePrintClauses: AcordDataSchema.shape.finePrintClauses,
    notableConditions: AcordDataSchema.shape.notableConditions,
})

/** Clarity's acordData reduced to what it may contribute — whatever the provider returned. */
export function clarityAcordContribution(acordData: unknown): Partial<Record<(typeof CLARITY_ACORD_KEYS)[number], unknown[]>> {
    if (!acordData || typeof acordData !== "object" || Array.isArray(acordData)) return {}
    const source = acordData as Record<string, unknown>
    const out: Partial<Record<(typeof CLARITY_ACORD_KEYS)[number], unknown[]>> = {}
    for (const key of CLARITY_ACORD_KEYS) {
        if (Array.isArray(source[key])) out[key] = source[key] as unknown[]
    }
    return out
}
