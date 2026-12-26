import type { CoverState, Peril } from "./policy-facts"

/**
 * An advisor's insured buildings, by where they stand and by what each policy
 * states about an earthquake, a flood or a fire.
 *
 * The area comes from the postcode in the risk address the document prints. It
 * is a place, not a hazard rating: the app holds no hazard map and says none.
 * A building with no readable postcode is counted and listed, never dropped.
 *
 * Pure: `exposure-data.ts` does the reading.
 */

/** Postcode prefix to regional unit. Two digits, or three where two would mislead. */
const AREAS: readonly (readonly [prefixes: string, el: string, en: string])[] = [
    ["10 11 12 13 14 15 16 17 18 19", "Αττική", "Attica"],
    ["20", "Κορινθία", "Corinthia"], ["21", "Αργολίδα", "Argolis"], ["22", "Αρκαδία", "Arcadia"],
    ["23", "Λακωνία", "Laconia"], ["24", "Μεσσηνία", "Messenia"], ["25 26", "Αχαΐα", "Achaea"],
    ["27", "Ηλεία", "Elis"], ["28", "Κεφαλονιά και Ιθάκη", "Kefalonia and Ithaca"], ["29", "Ζάκυνθος", "Zakynthos"],
    ["30", "Αιτωλοακαρνανία", "Aetolia-Acarnania"], ["31", "Λευκάδα", "Lefkada"], ["32", "Βοιωτία", "Boeotia"],
    ["33", "Φωκίδα", "Phocis"], ["34", "Εύβοια", "Euboea"], ["35", "Φθιώτιδα", "Phthiotis"],
    ["36", "Ευρυτανία", "Evrytania"], ["37 38", "Μαγνησία", "Magnesia"], ["40 41", "Λάρισα", "Larissa"],
    ["42", "Τρίκαλα", "Trikala"], ["43", "Καρδίτσα", "Karditsa"], ["44 45", "Ιωάννινα", "Ioannina"],
    ["46", "Θεσπρωτία", "Thesprotia"], ["47", "Άρτα", "Arta"], ["48", "Πρέβεζα", "Preveza"], ["49", "Κέρκυρα", "Corfu"],
    ["50", "Κοζάνη", "Kozani"], ["51", "Γρεβενά", "Grevena"], ["52", "Καστοριά", "Kastoria"], ["53", "Φλώρινα", "Florina"],
    ["54 55 56 57", "Θεσσαλονίκη", "Thessaloniki"], ["58", "Πέλλα", "Pella"], ["59", "Ημαθία", "Imathia"],
    ["60", "Πιερία", "Pieria"], ["61", "Κιλκίς", "Kilkis"], ["62", "Σέρρες", "Serres"], ["63", "Χαλκιδική", "Chalkidiki"],
    ["64 65", "Καβάλα", "Kavala"], ["66", "Δράμα", "Drama"], ["67", "Ξάνθη", "Xanthi"], ["68 69", "Έβρος και Ροδόπη", "Evros and Rhodope"],
    ["70 71", "Ηράκλειο", "Heraklion"], ["72", "Λασίθι", "Lasithi"], ["73", "Χανιά", "Chania"], ["74", "Ρέθυμνο", "Rethymno"],
    ["801", "Κύθηρα", "Kythira"], ["81", "Λέσβος και Λήμνος", "Lesbos and Lemnos"], ["82", "Χίος", "Chios"],
    ["83", "Σάμος και Ικαρία", "Samos and Ikaria"], ["84", "Κυκλάδες", "Cyclades"], ["85", "Δωδεκάνησα", "Dodecanese"],
]
const BY_PREFIX = new Map(AREAS.flatMap((area) => area[0].split(" ").map((prefix) => [prefix, area] as const)))

/** The Greek postcode printed in an address, as five digits. */
export function postcodeIn(address: string | null | undefined): string | null {
    // «Τ.Κ. 104 38», «10438 Αθήνα». The last one wins: the postcode follows the street number.
    const found = [...(address ?? "").matchAll(/(?<!\d)(\d{3})\s?(\d{2})(?!\d)/g)].map((m) => m[1] + m[2]).filter((code) => areaOf(code))
    return found.at(-1) ?? null
}
const areaOf = (postcode: string) => BY_PREFIX.get(postcode.slice(0, 3)) ?? BY_PREFIX.get(postcode.slice(0, 2)) ?? null

/** A stable id for the area (its first prefix), or null when it cannot be placed. */
export const areaId = (postcode: string | null) => (postcode ? (areaOf(postcode)?.[0].split(" ")[0] ?? null) : null)
export function areaName(id: string, language: "el" | "en"): string {
    const area = BY_PREFIX.get(id)
    return area ? area[language === "el" ? 1 : 2] : ""
}

export interface InsuredBuilding {
    policyId: string
    clientId: string
    client: string
    phone: string | null
    email: string | null
    /** The insured address or the owner's own name for the policy. */
    title: string
    insurer: string
    postcode: string | null
    business: boolean
    sum: number | null
    /** The rebuilding cost the document states, when it states one. */
    rebuild: number | null
    cover: Record<Peril, CoverState>
}

export interface ExposureTotals {
    buildings: number
    clients: number
    sum: number
    /** Buildings whose policy states no sum insured: outside `sum`, and said so. */
    noSum: number
    state: Record<CoverState, number>
}

export function totalsOf(rows: readonly InsuredBuilding[], peril: Peril): ExposureTotals {
    const state: Record<CoverState, number> = { yes: 0, no: 0, unstated: 0 }
    for (const row of rows) state[row.cover[peril]] += 1
    return {
        buildings: rows.length,
        clients: new Set(rows.map((r) => r.clientId)).size,
        sum: rows.reduce((sum, r) => sum + (r.sum ?? 0), 0),
        noSum: rows.filter((r) => r.sum === null).length,
        state,
    }
}

/** «none» holds the buildings whose address has no readable postcode. */
export const NO_AREA = "none"

export function byArea(rows: readonly InsuredBuilding[], peril: Peril) {
    const groups = new Map<string, InsuredBuilding[]>()
    for (const row of rows) {
        const id = areaId(row.postcode) ?? NO_AREA
        groups.set(id, [...(groups.get(id) ?? []), row])
    }
    return [...groups].map(([id, members]) => ({ id, ...totalsOf(members, peril) }))
        .sort((a, b) => Number(a.id === NO_AREA) - Number(b.id === NO_AREA) || b.buildings - a.buildings || b.sum - a.sum)
}

/** How much of the selection sits with each insurer: one event reaches them all at once. */
export function byInsurer(rows: readonly InsuredBuilding[]) {
    const groups = new Map<string, { buildings: number; sum: number }>()
    for (const row of rows) {
        const group = groups.get(row.insurer) ?? { buildings: 0, sum: 0 }
        groups.set(row.insurer, { buildings: group.buildings + 1, sum: group.sum + (row.sum ?? 0) })
    }
    return [...groups].map(([insurer, g]) => ({ insurer, ...g })).sort((a, b) => b.buildings - a.buildings || b.sum - a.sum)
}

/** Whom to call first: cover ruled out, then not stated, then the larger sums. */
export function callOrder(rows: readonly InsuredBuilding[], peril: Peril) {
    const rank: Record<CoverState, number> = { no: 0, unstated: 1, yes: 2 }
    return [...rows].sort((a, b) => rank[a.cover[peril]] - rank[b.cover[peril]] || (b.sum ?? 0) - (a.sum ?? 0) || a.client.localeCompare(b.client, "el"))
}

/** Insured for less than the document says it costs to rebuild. Two stated figures, or no answer. */
export const underinsured = (row: Pick<InsuredBuilding, "sum" | "rebuild">) => row.sum !== null && row.rebuild !== null && row.sum < row.rebuild
export const cannotCompare = (row: Pick<InsuredBuilding, "sum" | "rebuild">) => row.sum === null || row.rebuild === null
