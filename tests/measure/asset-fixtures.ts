/**
 * PW-ASSET-01 — the household that can PRODUCE every grouping case.
 *
 * STEP0 §1.3 found that no existing fixture could show the asset arrangement at
 * all: every dev vehicle had one policy, so a backfill "would not demonstrate
 * the grouping; only the fixture will". This is that fixture. Each row names the
 * case it exists to reproduce, because a fixture that cannot produce a defect
 * cannot prove a guard against it.
 *
 * What it holds (23 policies → 13 assets + 5 that stand alone):
 *
 *   one car, three policies     in force · ending soon · expired   → «2 από 3», a note, never "expired"
 *   one car, one policy         ending within the window           → «Λήγει σε … ημέρες»
 *   one home, three policies    priced · premium unread · end date unreadable
 *   one pet, two policies       a NAME is a prompt case            → two rows, never merged
 *   two masked plates           «(XXXX)» twice                     → two rows, never one car
 *   a homoglyph pair            «ΑΒΕ-1234» Greek / «ABE-1234» Latin → two assets, never one
 *   one boat                    expired                            → «Έληξε στις …»
 *   one car, failed extraction  stored `action_needed`, end +200d,  → «Λείπουν στοιχεία», amber, NEVER green;
 *                               premium 0 (the upload default)        «Δεν διαβάστηκε το ασφάλιστρο», never «0 €»
 *   one car, two ending soon    in 5 days · in 25 days             → «Λήγει σε 25 ημέρες» + «1 λήγει νωρίτερα»
 *   one scooter, typed by hand  never analysed                     → «Σε ισχύ έως …» + «1 δεν έχει αναλυθεί»
 *   two flats, one address      85 τ.μ. · 120 τ.μ.                 → two rows, told apart by their size
 *   health ×2, life ×1          no single insured thing            → «Υπόλοιπα ασφαλιστήρια»
 *
 * Local-dev database only; refuses the production project by ref.
 */

const DAY = 86_400_000

/** Policy-number prefix — isolates this fixture's rows on the account. */
export const ASSET_HOUSEHOLD_PREFIX = "WH-ASSET-"

const PROD_GUARD =
    /cquudefwfwrmvpftuhyl/.test(process.env.DATABASE_URL || "") ||
    /cquudefwfwrmvpftuhyl/.test(process.env.DIRECT_URL || "")

const utcMidnight = (offsetDays: number) => {
    const d = new Date(Date.now() + offsetDays * DAY)
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

export interface AssetFixturePolicySpec {
    /** Suffix after the prefix; also the handle the specs assert on. */
    key: string
    lineOfBusiness: "motor" | "motorbike" | "home" | "pet" | "boat" | "health" | "life"
    insurerName: string
    /** Days from now; negative = already ended. */
    endInDays: number
    /** Term length in days (default one year). */
    termDays?: number
    /** null = no premium was read off the document. 0 = the same thing as the upload path stores it (`premiumAmount ?? 0`). */
    premiumAmount: number | null
    /** The envelope's end date came back unparsable → lifecycle `unknown_duration`. */
    unreadableEnd?: boolean
    /** The stored ingestion status (default `active`). `action_needed` is what every failure path of the analysis writes. */
    storedStatus?: "active" | "action_needed"
    /** Typed in by hand: no analysis run, `lastAnalyzedAt` null. */
    neverAnalysed?: boolean
    vehicle?: { make?: string; model?: string; plateNumber: string }
    property?: { address: string; squareMeters?: number }
    pet?: { name: string }
    marineVessel?: { name?: string; registryNumber: string }
    /** The grouping case this row exists to reproduce. */
    reproduces: string
}

export const ASSET_HOUSEHOLD = {
    yarisPlate: "ΙΚΧ-1234",
    pandaPlate: "ΝΞΗ-7890",
    homeAddress: "Λεωφόρος Κηφισίας 123, Αθήνα 115 23",
    homeStreet: "Λεωφόρος Κηφισίας 123",
    petName: "Μαξ",
    maskedPlate: "(XXXX)",
    greekPlate: "ΑΒΕ-1234",
    latinPlate: "ABE-1234",
    vesselName: "Αφροδίτη",
    vesselRegistry: "ΛΠ-4521",
    civicPlate: "ΥΖΑ-4411",
    golfPlate: "ΒΚΡ-2020",
    vespaPlate: "ΟΑΤ-0303",
    flatsAddress: "Ερμού 12, Αθήνα 105 63",
    flatsStreet: "Ερμού 12",
    /** Policies in total, and how they split. Σ asset policies + ungrouped = total. */
    policyCount: 23,
    assetCount: 13,
    ungroupedCount: 5,
    /** Policies whose resolved lifecycle is `expired` (YARIS-3, BOAT-1) — what `/wallet?status=expired` must list. */
    expiredPolicyKeys: ["YARIS-3", "BOAT-1"],
} as const

export function assetHouseholdPolicies(): AssetFixturePolicySpec[] {
    const H = ASSET_HOUSEHOLD
    return [
        // ── one car, three policies ─────────────────────────────────────────
        { key: "YARIS-1", lineOfBusiness: "motor", insurerName: "Interamerican", endInDays: 210, premiumAmount: 340,
          vehicle: { make: "Toyota", model: "Yaris", plateNumber: H.yarisPlate },
          reproduces: "the policy that keeps the car covered: the statement's date" },
        { key: "YARIS-2", lineOfBusiness: "motor", insurerName: "Ergo", endInDays: 20, premiumAmount: 60,
          vehicle: { plateNumber: `${H.yarisPlate} ` },
          reproduces: "in force but ending inside the window while a later one covers — must be SAID beside the statement, not hidden by it; also carries no make/model, so the name must come from a sibling" },
        { key: "YARIS-3", lineOfBusiness: "motor", insurerName: "Generali", endInDays: -40, premiumAmount: 310,
          vehicle: { make: "Toyota", model: "Yaris", plateNumber: H.yarisPlate },
          reproduces: "expired on a car that is still covered — the car must be neither 'expired' nor 3-of-3" },

        // ── one car, one policy, ending soon ────────────────────────────────
        { key: "PANDA-1", lineOfBusiness: "motor", insurerName: "Εθνική Ασφαλιστική", endInDays: 12, termDays: 182, premiumAmount: 145,
          vehicle: { make: "Fiat", model: "Panda", plateNumber: H.pandaPlate },
          reproduces: "the only cover ends inside the window → «Λήγει σε 12 ημέρες»; a six-month term, so the cost must not say «/έτος»" },

        // ── one home, three policies ────────────────────────────────────────
        { key: "HOME-1", lineOfBusiness: "home", insurerName: "Generali", endInDays: 300, premiumAmount: 220,
          property: { address: H.homeAddress },
          reproduces: "a priced home policy" },
        { key: "HOME-2", lineOfBusiness: "home", insurerName: "Εθνική Ασφαλιστική", endInDays: 300, premiumAmount: null,
          property: { address: H.homeAddress },
          reproduces: "in force with NO premium read — the cost must say one policy is left out, not absorb it as zero" },
        { key: "HOME-3", lineOfBusiness: "home", insurerName: "Interamerican", endInDays: 150, premiumAmount: 90, unreadableEnd: true,
          property: { address: H.homeAddress },
          reproduces: "an end date that was not read — counts in the denominator, never in 'in force'" },

        // ── a pet known only by its name ────────────────────────────────────
        { key: "PET-1", lineOfBusiness: "pet", insurerName: "Interamerican", endInDays: 120, premiumAmount: 180,
          pet: { name: H.petName }, reproduces: "pet by name only" },
        { key: "PET-2", lineOfBusiness: "pet", insurerName: "Ergo", endInDays: 240, premiumAmount: 95,
          pet: { name: H.petName }, reproduces: "same NAME as PET-1 — a prompt case in STEP0 §3.4, so it must NOT merge" },

        // ── two plates the extractor could not read ─────────────────────────
        { key: "MASK-1", lineOfBusiness: "motor", insurerName: "Allianz", endInDays: 90, premiumAmount: 280,
          vehicle: { plateNumber: H.maskedPlate }, reproduces: "masked plate" },
        { key: "MASK-2", lineOfBusiness: "motor", insurerName: "Groupama", endInDays: 95, premiumAmount: 300,
          vehicle: { plateNumber: H.maskedPlate }, reproduces: "same MASK as MASK-1 — two unread plates are not one car" },

        // ── a Greek/Latin homoglyph pair ────────────────────────────────────
        { key: "GLYPH-EL", lineOfBusiness: "motor", insurerName: "Interlife", endInDays: 180, premiumAmount: 260,
          vehicle: { plateNumber: H.greekPlate }, reproduces: "Greek capitals" },
        { key: "GLYPH-LAT", lineOfBusiness: "motor", insurerName: "Υδρόγειος", endInDays: 185, premiumAmount: 270,
          vehicle: { plateNumber: H.latinPlate }, reproduces: "visually identical, byte-different — two vehicles can produce this pair, so two assets" },

        // ── a boat whose cover ended ────────────────────────────────────────
        { key: "BOAT-1", lineOfBusiness: "boat", insurerName: "Generali", endInDays: -15, premiumAmount: 410,
          marineVessel: { name: H.vesselName, registryNumber: H.vesselRegistry },
          reproduces: "every policy ended → «Έληξε στις …», amber, never green" },

        // ── a car whose document was not properly read (REVIEW.md C1) ───────
        { key: "CIVIC-1", lineOfBusiness: "motor", insurerName: "Allianz", endInDays: 200, premiumAmount: 0, storedStatus: "action_needed",
          vehicle: { make: "Honda", model: "Civic", plateNumber: H.civicPlate },
          reproduces: "the analysis failed and left the plate, a far-off end date and the upload path's premium of 0 behind — the car must be amber «Λείπουν στοιχεία», never «Σε ισχύ έως», and must not state «0 €/έτος»" },

        // ── one car, both policies inside the window (REVIEW.md M2) ─────────
        { key: "GOLF-1", lineOfBusiness: "motor", insurerName: "Ergo", endInDays: 5, premiumAmount: 210,
          vehicle: { make: "Volkswagen", model: "Golf", plateNumber: H.golfPlate },
          reproduces: "ends in 5 days while the row quotes 25 — must be said as «1 λήγει νωρίτερα»" },
        { key: "GOLF-2", lineOfBusiness: "motor", insurerName: "Generali", endInDays: 25, premiumAmount: 75,
          vehicle: { plateNumber: H.golfPlate },
          reproduces: "the last cover to end: the statement's day count" },

        // ── typed in by hand, never analysed (REVIEW.md M6) ─────────────────
        { key: "VESPA-1", lineOfBusiness: "motorbike", insurerName: "Interlife", endInDays: 160, premiumAmount: 120, neverAnalysed: true,
          vehicle: { make: "Piaggio", model: "Vespa", plateNumber: H.vespaPlate },
          reproduces: "its own pill is green, and nobody has read a document — the row must say «1 δεν έχει αναλυθεί»" },

        // ── two flats in one building (REVIEW.md M4) ────────────────────────
        { key: "FLAT-A", lineOfBusiness: "home", insurerName: "Ergo", endInDays: 220, premiumAmount: 160,
          property: { address: H.flatsAddress, squareMeters: 85 },
          reproduces: "the same address as FLAT-B to the last character, a different stated size — two homes" },
        { key: "FLAT-B", lineOfBusiness: "home", insurerName: "Groupama", endInDays: 260, premiumAmount: 240,
          property: { address: H.flatsAddress, squareMeters: 120 },
          reproduces: "must NOT merge with FLAT-A, and must be told apart from it on screen" },

        // ── no single insured thing ─────────────────────────────────────────
        { key: "HLT-1", lineOfBusiness: "health", insurerName: "Εθνική Ασφαλιστική", endInDays: 40, premiumAmount: 950, reproduces: "health: never an asset" },
        { key: "HLT-2", lineOfBusiness: "health", insurerName: "Interamerican", endInDays: 200, premiumAmount: 480, reproduces: "health: never an asset" },
        { key: "LIFE-1", lineOfBusiness: "life", insurerName: "NN Hellas", endInDays: 400, premiumAmount: 500, reproduces: "life: never an asset" },
    ]
}

async function createAssetFixturePolicy(db: any, ownerId: string, spec: AssetFixturePolicySpec): Promise<string> {
    const policyNumber = `${ASSET_HOUSEHOLD_PREFIX}${spec.key}`
    const end = utcMidnight(spec.endInDays)
    const start = utcMidnight(spec.endInDays - (spec.termDays ?? 365))
    const analyzedAt = spec.neverAnalysed ? null : new Date(Date.now() - 5 * DAY)

    const acordData: Record<string, unknown> = {
        _version: 3,
        policy: {
            insurerName: spec.insurerName,
            policyNumber,
            lineOfBusiness: spec.lineOfBusiness,
            effectiveDate: start.toISOString().slice(0, 10),
            // An envelope value that EXISTS but cannot be parsed is how a real
            // unreadable end date arrives; resolvePolicyLifecycle must answer
            // `unknown_duration`, never fall back to the column.
            expirationDate: spec.unreadableEnd ? "(XXXX)" : end.toISOString().slice(0, 10),
            ...(spec.premiumAmount ? { premium: { amount: spec.premiumAmount, currency: "EUR" } } : {}),
        },
        extraction: {
            source: "fixture",
            extractedAt: new Date().toISOString(),
            reviewState: "unconfirmed",
            summaryLanguage: "el",
        },
    }
    if (spec.vehicle) acordData.vehicle = spec.vehicle
    if (spec.property) acordData.property = spec.property
    if (spec.pet) acordData.pet = spec.pet
    if (spec.marineVessel) acordData.marineVessel = spec.marineVessel

    const data = {
        ownerUserId: ownerId,
        createdByUserId: ownerId,
        policyNumber,
        insurerName: spec.insurerName,
        lineOfBusiness: spec.lineOfBusiness,
        status: spec.storedStatus ?? "active",
        startDate: start,
        endDate: end,
        coverageEndDate: spec.unreadableEnd ? null : end,
        premiumAmount: spec.premiumAmount,
        premiumCurrency: "EUR",
        coverageSummary: "Σύνοψη δοκιμαστικού ασφαλιστηρίου.",
        lastAnalyzedAt: analyzedAt,
        acordData,
    }

    let policy = await db.policy.findFirst({ where: { ownerUserId: ownerId, policyNumber }, select: { id: true } })
    if (policy) {
        await db.policy.update({ where: { id: policy.id }, data })
    } else {
        policy = await db.policy.create({ data, select: { id: true } })
    }

    const run = await db.policyAnalysisRun.findFirst({ where: { policyId: policy.id }, select: { id: true } })
    if (!run && analyzedAt) {
        await db.policyAnalysisRun.create({
            data: {
                policyId: policy.id,
                userId: ownerId,
                provider: "fixture",
                model: "fixture",
                status: "completed",
                overallSuccessPct: 100,
                startedAt: analyzedAt,
                finishedAt: analyzedAt,
            },
        })
    }
    return policy.id
}

/**
 * Rebuild the account's wallet as the asset household. Clears the WHOLE wallet
 * first — a portfolio shape is a property of the whole wallet, and another
 * fixture's leftovers would be measured as part of this one (the lesson
 * recorded in `applyPortfolioState`).
 */
export async function applyAssetHouseholdFixture(db: any, ownerEmail: string): Promise<Record<string, string>> {
    if (PROD_GUARD) {
        throw new Error("applyAssetHouseholdFixture: refusing to run against the PRODUCTION database")
    }
    const owner = await db.user.findUnique({ where: { email: ownerEmail }, select: { id: true } })
    if (!owner) throw new Error(`applyAssetHouseholdFixture: ${ownerEmail} not provisioned — run global-setup first`)

    await db.policy.deleteMany({ where: { ownerUserId: owner.id } })

    const idByKey: Record<string, string> = {}
    for (const spec of assetHouseholdPolicies()) {
        idByKey[spec.key] = await createAssetFixturePolicy(db, owner.id, spec)
    }
    return idByKey
}
