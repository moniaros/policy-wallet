/**
 * PW-ASSET-01 Stage 1 — the words on an asset row, and its cost.
 *
 * Pinned against the REAL Greek bundle, not a stub: the claim is about what a
 * policyholder reads. LEXICON row 22 (H-015) and H-018 are the contract —
 * the state is a verb phrase, the denominator is always printed, and what the
 * statement leaves out is said beside it rather than absorbed.
 */
import { describe, expect, it } from "vitest"
import { resolveAssetCost } from "@/lib/assets/asset-cost"
import { buildAssetView, type AssetCopy } from "@/lib/assets/asset-view"
import type { AssetMemberStatus } from "@/lib/assets/asset-status"
import { el } from "@/lib/i18n/translations/el"
import { TONE_PILL } from "@/lib/wallet/policy-status-view"
import { en } from "@/lib/i18n/translations/en"

const DAY = 86_400_000
const NOW = new Date("2026-11-24T10:00:00Z")
const inDays = (days: number) => new Date(Date.UTC(2026, 10, 24) + days * DAY)

const ASSET = { id: "a1", type: "vehicle" as const, identifier: "ΙΚΧ-1234", description: "Toyota Yaris", detail: null as string | null, floorArea: null as number | null }

const member = (key: AssetMemberStatus["key"], days: number | null, analysed?: boolean): AssetMemberStatus => ({
    key,
    endDate: days === null ? null : inDays(days),
    daysUntilExpiry: days,
    analysed,
})

/** A stored policy as the cost reads it. */
const stored = (days: number, premiumAmount: number | null, over: Record<string, unknown> = {}) => ({
    id: `p${days}`,
    policyNumber: `N-${days}`,
    insurerName: "Interamerican",
    status: "active",
    startDate: inDays(days - 365),
    endDate: inDays(days),
    premiumAmount,
    premiumCurrency: "EUR",
    acordData: { policy: { expirationDate: inDays(days).toISOString().slice(0, 10) } },
    ...over,
})

const view = (
    members: AssetMemberStatus[],
    policies: ReturnType<typeof stored>[] = [],
    asset: Omit<typeof ASSET, "description" | "type"> & { description: string | null; type: "vehicle" | "property" } = ASSET
) => {
    const built = buildAssetView(asset, members, resolveAssetCost(policies, NOW), el.assets, el.status, "el")
    // Intl puts a NO-BREAK SPACE between the figure and «€» (so the two never
    // split across lines). Compared here as an ordinary space.
    return { ...built, cost: built.cost ? { ...built.cost, text: built.cost.text.replace(/\u00a0/g, " ") } : null }
}

describe("the Greek bundle satisfies the composer's contract", () => {
    it("both locales carry every string the composer reads", () => {
        // Compile-time: `el.assets` and `en.assets` are assignable to AssetCopy.
        const copies: AssetCopy[] = [el.assets, en.assets]
        for (const copy of copies) {
            expect(copy.count.one).toContain("{m}")
            expect(copy.count.of).toContain("{n}")
            expect(copy.count.of).toContain("{m}")
            expect(copy.status.inForce).toContain("{date}")
            expect(copy.status.expired).toContain("{date}")
            expect(copy.status.expiringMany).toContain("{days}")
            expect(copy.cost.perYear).toContain("{amount}")
            expect(copy.cost.forTerm).toContain("{amount}")
            for (const counted of [...Object.values(copy.notes), copy.cost.duplicateOne, copy.cost.duplicateMany]) {
                expect(counted).toContain("{count}")
            }
        }
    })

    it("uses no umbrella noun for the thing insured (LEXICON row 22)", () => {
        const all = JSON.stringify(el.assets)
        for (const banned of ["αντικείμεν", "περιουσιακ", "πράγμα"]) {
            expect(all.toLowerCase()).not.toContain(banned)
        }
    })
})

describe("what an asset row says", () => {
    it("names the car by make and model, with the plate beneath", () => {
        const v = view([member("active", 210)])
        expect(v.primary).toBe("Toyota Yaris")
        expect(v.secondary).toBe("ΙΚΧ-1234")
    })

    it("falls back to the identifier when the document names nothing", () => {
        const v = view([member("active", 210)], [], { ...ASSET, description: null })
        expect(v.primary).toBe("ΙΚΧ-1234")
        expect(v.secondary).toBeNull()
    })

    it("a home shows its locality beneath the street line, so two streets of one name can be told apart", () => {
        const home = { id: "h1", type: "property" as const, identifier: "Λεωφόρος Κηφισίας 123", description: null, detail: "Μαρούσι 151 24", floorArea: null }
        const v = view([member("active", 210)], [], home)
        expect(v.primary).toBe("Λεωφόρος Κηφισίας 123")
        expect(v.secondary).toBe("Μαρούσι 151 24")
    })

    it("two homes at one address are told apart by floor area, formatted for the reader's language", () => {
        const NBSP = String.fromCharCode(160)
        const flat = { id: "h2", type: "property" as const, identifier: "Ερμού 12", description: null, detail: "Αθήνα 105 63", floorArea: 85 }
        // A no-break space keeps «85» and «τ.μ.» on one line.
        expect(view([member("active", 210)], [], flat).secondary).toBe(`Αθήνα 105 63 · 85${NBSP}τ.μ.`)
        // Greek groups thousands with a point, and has no Latin unit.
        expect(view([member("active", 210)], [], { ...flat, detail: null, floorArea: 1200 }).secondary).toBe(`1.200${NBSP}τ.μ.`)
        const english = buildAssetView({ ...flat, floorArea: 1200 }, [member("active", 210)], { state: "none" }, en.assets, en.status, "en")
        expect(english.secondary).toBe(`Αθήνα 105 63 · 1,200${NBSP}m²`)
    })

    // ── REVIEW.md C1 ────────────────────────────────────────────────────────
    it("a policy that needs review is amber and says what is true of the record — never «Σε ισχύ έως», whatever its end date", () => {
        const v = view([member("action_needed", 200)])
        expect(v).toMatchObject({ statusText: "Λείπουν στοιχεία", tone: "warning", countText: "1 ασφαλιστήριο" })
        // A fact about the record, not an instruction about the car's insurance.
        expect(v.statusText).not.toMatch(/απαιτ|ενέργει|πρέπει/i)
        expect(v.statusText).not.toMatch(/ισχύ|\d/)
        // The statement already says it; the note does not repeat it.
        expect(v.notes).toEqual([])
    })

    it("beside a readable policy, the one that needs review is a note and is not in the numerator", () => {
        const v = view([member("active", 210), member("action_needed", 300)])
        expect(v.statusText).toBe("Σε ισχύ έως 22/06/2027")
        expect(v.countText).toBe("1 από 2 ασφαλιστήρια")
        expect(v.notes).toEqual(["1 με στοιχεία που λείπουν"])
        expect(view([member("active", 210), member("action_needed", 300), member("action_needed", 301)]).notes).toEqual(["2 με στοιχεία που λείπουν"])
    })

    it("a document never analysed is said beside the statement", () => {
        expect(view([member("active", 210, false)]).notes).toEqual(["1 δεν έχει αναλυθεί"])
        expect(view([member("active", 210, false), member("active", 211, false)]).notes).toEqual(["2 δεν έχουν αναλυθεί"])
        expect(view([member("active", 210, true)]).notes).toEqual([])
        // Not known is not "never": nothing is said.
        expect(view([member("active", 210)]).notes).toEqual([])
    })

    // ── REVIEW.md M2 ────────────────────────────────────────────────────────
    it("«Λήγει σε 25 ημέρες» says there is one that ends sooner", () => {
        const v = view([member("expiring_soon", 5), member("expiring_soon", 25)])
        expect(v.statusText).toBe("Λήγει σε 25 ημέρες")
        expect(v.notes).toEqual(["1 λήγει νωρίτερα"])
        expect(view([member("expiring_soon", 0), member("expiring_soon", 3), member("expiring_soon", 30)]).notes).toEqual(["2 λήγουν νωρίτερα"])
    })

    it("the pill's classes are the lifecycle palette's, resolved with the tone", () => {
        const tones = [
            view([member("active", 210)]),
            view([member("expiring_soon", 12)]),
            view([member("action_needed", 200)]),
            view([member("expired", -15)]),
            view([member("unknown_duration", null)]),
        ]
        expect(tones.map((v) => v.tone)).toEqual(["positive", "critical", "warning", "warning", "neutral"])
        for (const v of tones) expect(v.pillClass).toBe(TONE_PILL[v.tone])
        // Green and amber are different classes: a renderer cannot show one for the other.
        expect(tones[0].pillClass).not.toBe(tones[2].pillClass)
    })

    it("one expired among live ones: «Σε ισχύ έως …», 2 of 3, green — never «Έληξε»", () => {
        const v = view([member("active", 210), member("expiring_soon", 20), member("expired", -40)])
        expect(v.statusText).toBe("Σε ισχύ έως 22/06/2027")
        expect(v.tone).toBe("positive")
        expect(v.countText).toBe("2 από 3 ασφαλιστήρια")
        expect(v.notes).toEqual(["1 λήγει σύντομα"])
    })

    it("marks only the DENOMINATOR as the count, so «2 από 3» cannot report 2 as the total", () => {
        const v = view([member("active", 210), member("expiring_soon", 20), member("expired", -40)])
        expect(v.policyCount).toBe(3)
        expect(v.countBefore).toBe("2 από ")
        expect(v.countAfter).toBe(" ασφαλιστήρια")
        expect(`${v.countBefore}${v.policyCount}${v.countAfter}`).toBe(v.countText)
    })

    it("a lone policy reads «1 ασφαλιστήριο», not «1 από 1»", () => {
        const v = view([member("active", 210)])
        expect(v.countText).toBe("1 ασφαλιστήριο")
        expect(`${v.countBefore}${v.policyCount}${v.countAfter}`).toBe("1 ασφαλιστήριο")
    })

    it("the last cover ending inside the window is counted in days, in the alarm tone", () => {
        expect(view([member("expiring_soon", 12)])).toMatchObject({ statusText: "Λήγει σε 12 ημέρες", tone: "critical" })
        expect(view([member("expiring_soon", 1)]).statusText).toBe("Λήγει αύριο")
        expect(view([member("expiring_soon", 0)]).statusText).toBe("Λήγει σήμερα")
    })

    it("everything ended: amber and dated; no date read, no date invented", () => {
        expect(view([member("expired", -15)])).toMatchObject({ statusText: "Έληξε στις 09/11/2026", tone: "warning" })
        expect(view([member("cancelled", null)]).statusText).toBe("Δεν είναι σε ισχύ")
        // A cancelled policy keeps its SCHEDULED end date. Quoting it would
        // say «Έληξε στις» a date that has not come.
        expect(view([member("cancelled", 200)]).statusText).toBe("Δεν είναι σε ισχύ")
        expect(view([member("expired", -15), member("cancelled", 200)])).toMatchObject({
            statusText: "Δεν είναι σε ισχύ", countText: "2 από 2 ασφαλιστήρια", tone: "warning",
        })
    })

    it("an unread end date is neutral, and said as 'not read' — never as cover", () => {
        const v = view([member("unknown_duration", null)])
        expect(v).toMatchObject({ statusText: "Δεν διαβάστηκε η λήξη", tone: "neutral" })
        expect(v.notes).toEqual([])
    })

    it("an unread end date beside a readable one is a note, not part of the statement", () => {
        const v = view([member("active", 300), member("active", 300), member("unknown_duration", null)])
        expect(v.countText).toBe("2 από 3 ασφαλιστήρια")
        expect(v.notes).toEqual(["1 με λήξη που δεν διαβάστηκε"])
    })

    it("documents still being read say so", () => {
        expect(view([member("analyzing", null), member("analyzing", null)]).statusText).toBe("Η ανάγνωση συνεχίζεται")
        const mixed = view([member("active", 300), member("analyzing", null), member("analyzing", null)])
        expect(mixed.notes).toEqual(["2 διαβάζονται ακόμη"])
    })

    it("never prints a verdict, an all-clear or an advice verb", () => {
        const samples = [
            view([member("active", 210)]),
            view([member("expiring_soon", 12)]),
            view([member("expired", -15)]),
            view([member("unknown_duration", null)]),
            view([member("action_needed", 200)]),
            view([member("active", 210, false), member("action_needed", 300), member("expiring_soon", 5)]),
        ]
        for (const v of samples) {
            const text = [v.statusText, v.countText, ...v.notes].join(" ")
            expect(text).not.toMatch(/εντάξει|καλή κάλυψη|πλήρ|καλυμμέν|προτείνουμε|πρέπει|απαιτείται/i)
        }
    })

    it("English reads the same facts", () => {
        const v = buildAssetView(ASSET, [member("active", 210), member("expired", -40)], { state: "none" }, en.assets, en.status, "en")
        expect(v.statusText).toBe("In force until 22/06/2027")
        expect(v.countText).toBe("1 of 2 policies")
    })
})

describe("what an asset costs", () => {
    it("sums the term premiums of the policies in force, and says «/έτος» for annual terms", () => {
        const v = view([member("active", 210), member("expired", -40)], [stored(210, 340), stored(20, 60), stored(-40, 310)])
        expect(v.cost).toEqual({ text: "400 €/έτος", unread: false })
        expect(v.costExclusions).toEqual([])
    })

    it("never calls a six-month premium annual", () => {
        const sixMonths = stored(12, 145, { startDate: inDays(12 - 182) })
        expect(view([member("expiring_soon", 12)], [sixMonths]).cost).toEqual({
            text: "145 € για την περίοδο ασφάλισης",
            unread: false,
        })
    })

    it("an in-force policy with no premium read is left out AND said, not counted as zero", () => {
        const v = view([member("active", 300)], [stored(300, 220), stored(301, null)])
        expect(v.cost).toEqual({ text: "220 €/έτος", unread: false })
        expect(v.costExclusions).toEqual(["1 ασφαλιστήριο χωρίς καταγεγραμμένο ασφάλιστρο δεν προσμετράται στο σύνολο"])
    })

    it("no premium read at all: «not read», never 0 €", () => {
        const v = view([member("active", 300)], [stored(300, null)])
        expect(v.cost).toEqual({ text: "Δεν διαβάστηκε το ασφάλιστρο", unread: true })
        expect(v.cost!.text).not.toMatch(/\d/)
    })

    // ── REVIEW-2 M-A ────────────────────────────────────────────────────────
    // The upload path stores 0 when no premium was typed, and the analysis
    // overwrites it only when it reads one. A stored 0 is "not recorded".
    const NOT_RECORDED: Array<[string, unknown]> = [
        ["0, as the upload path stores it", 0],
        ["a Decimal-like zero, as the home page receives it", { toString: (): string => "0", valueOf: (): number => 0 }],
        ["the string \"0.00\"", "0.00"],
        ["a negative figure", -5],
    ]
    it.each(NOT_RECORDED)("a premium of %s is «not read» — never «0 €/έτος» beside a car's name", (_name, zero) => {
        const v = view([member("active", 300)], [stored(300, null, { premiumAmount: zero })])
        expect(v.cost).toEqual({ text: "Δεν διαβάστηκε το ασφάλιστρο", unread: true })
        expect(v.cost!.text).not.toMatch(/\d/)
    })

    it("beside a recorded premium, the unrecorded one is left out AND said — not absorbed as zero", () => {
        const v = view([member("active", 300), member("active", 301)], [stored(300, 340), stored(301, null, { premiumAmount: 0 })])
        expect(v.cost).toEqual({ text: "340 €/έτος", unread: false })
        expect(v.costExclusions).toEqual(["1 ασφαλιστήριο χωρίς καταγεγραμμένο ασφάλιστρο δεν προσμετράται στο σύνολο"])
    })

    it("the upload-default shape says the document was not read, and states no cost for it", () => {
        // stored action_needed, premium 0: the row must not say what it costs in the same breath.
        const v = view([member("action_needed", 365, false)], [stored(365, null, { status: "action_needed", premiumAmount: 0 })])
        expect(v.statusText).toBe("Λείπουν στοιχεία")
        expect(v.cost).toEqual({ text: "Δεν διαβάστηκε το ασφάλιστρο", unread: true })
    })

    it("nothing in force: no cost at all", () => {
        expect(view([member("expired", -15)], [stored(-15, 410)]).cost).toBeNull()
    })

    // ── REVIEW.md M5 ────────────────────────────────────────────────────────
    it("the same policy number uploaded twice: counted as two rows, priced once — and said", () => {
        const twice = [stored(300, 300, { id: "a", policyNumber: "DUP-1" }), stored(300, 300, { id: "b", policyNumber: "DUP-1" })]
        const v = view([member("active", 300), member("active", 300)], twice)
        expect(v.countText).toBe("2 από 2 ασφαλιστήρια")
        expect(v.cost!.text).toBe("300 €/έτος")
        expect(v.costExclusions).toEqual(["1 ασφαλιστήριο με τον ίδιο αριθμό δεν προσμετράται ξανά"])
        const thrice = [...twice, stored(300, 300, { id: "c", policyNumber: "DUP-1" })]
        expect(view([member("active", 300)], thrice).costExclusions).toEqual(["2 ασφαλιστήρια με τον ίδιο αριθμό δεν προσμετρώνται ξανά"])
    })

    it("a currency code Intl rejects is shown as written — the row does not throw", () => {
        const v = view([member("active", 300)], [stored(300, 220, { premiumCurrency: "EURO" })])
        expect(v.cost!.text).toBe("220 EURO/έτος")
    })

    it("a policy that needs review is still in the sum, as it is in the wallet total", () => {
        // One definition of the money (premium-footprint.ts). The STATEMENT is
        // what refuses to call it cover in force.
        const v = view([member("action_needed", 200)], [stored(200, 180, { status: "action_needed" })])
        expect(v.statusText).toBe("Λείπουν στοιχεία")
        expect(v.cost!.text).toBe("180 €/έτος")
    })

    it("a foreign-currency policy is left out and said", () => {
        const v = view([member("active", 300)], [stored(300, 220), stored(301, 500), stored(302, 90, { premiumCurrency: "GBP" })])
        expect(v.cost!.text).toBe("720 €/έτος")
        expect(v.costExclusions).toEqual(["1 ασφαλιστήριο σε άλλο νόμισμα δεν προσμετράται στο σύνολο"])
    })
})
