/**
 * PW-ASSET-01 Stage 1 — which policies are "one thing".
 *
 * `deriveAssets` only arranges; it must never change which policies are
 * reachable or assert that two contracts cover one car when nothing proves it
 * (docs/transformation/ASSET-REFRAME-SPEC.md §2–§4). The dangerous direction is
 * the MERGE: a list that is merely longer costs the reader a second, a wrong
 * merge tells them two unrelated policies insure the same thing.
 *
 * WHAT THIS WALKS: `checkGroupingInvariants`, one checker, run against the real
 * `deriveAssets` (must be clean) and against three PROBE groupers committed
 * below, each of which makes one of the mistakes the spec exists to prevent
 * (must be caught). A checker that has never been red has not been tested
 * against the thing it is for.
 *
 * WHAT IT CLAIMS: for the household below, which holds every case STEP0 §3.4
 * lists — not for arbitrary input. The live pages are checked on the same
 * shapes by tests/measure/dashboard-assets.spec.ts.
 */
import { describe, expect, it } from "vitest"
import { deriveAssets, type AssetDerivation, type AssetPolicySource } from "@/lib/assets/derive-assets"
import { policyAssetIdentifier } from "@/lib/wallet/policy-identity"

type P = AssetPolicySource & { id: string }
const policy = (id: string, lineOfBusiness: string, acordData: unknown, ownerKey = "me"): P => ({ id, lineOfBusiness, acordData, ownerKey })

const HOUSEHOLD: P[] = [
    policy("yaris-1", "motor", { vehicle: { make: "Toyota", model: "Yaris", plateNumber: "ΙΚΧ-1234" } }),
    policy("yaris-2", "motor", { vehicle: { plateNumber: " ΙΚΧ-1234 " } }),
    policy("yaris-3", "motorbike", { vehicle: { plateNumber: "ικχ-1234" } }),
    policy("panda-1", "motor", { vehicle: { make: "Fiat", model: "Panda", plateNumber: "ΝΞΗ-7890" } }),
    policy("home-1", "home", { property: { address: "Λεωφόρος Κηφισίας 123, Αθήνα 115 23" } }),
    policy("home-2", "renters", { property: { address: "Λεωφόρος Κηφισίας 123,  Αθήνα 115 23" } }),
    policy("home-other-city", "home", { property: { address: "Λεωφόρος Κηφισίας 123, Λάρισα" } }),
    policy("pet-1", "pet", { pet: { name: "Μαξ" } }),
    policy("pet-2", "pet", { pet: { name: "Μαξ" } }),
    policy("mask-1", "motor", { vehicle: { plateNumber: "(XXXX)" } }),
    policy("mask-2", "motor", { vehicle: { plateNumber: "(XXXX)" } }),
    policy("sentinel-1", "motor", { vehicle: { plateNumber: "__PENDING_EXTRACTION__" } }),
    policy("sentinel-2", "motor", { vehicle: { plateNumber: "__PENDING_EXTRACTION__" } }),
    policy("glyph-el", "motor", { vehicle: { plateNumber: "ΑΒΕ-1234" } }),
    policy("glyph-lat", "motor", { vehicle: { plateNumber: "ABE-1234" } }),
    policy("hyphen-a", "motor", { vehicle: { plateNumber: "ΖΗΤ-5555" } }),
    policy("hyphen-b", "motor", { vehicle: { plateNumber: "ΖΗΤ 5555" } }),
    policy("boat-1", "boat", { marineVessel: { name: "Αφροδίτη", registryNumber: "ΛΠ-4521" } }),
    policy("health-1", "health", {}),
    policy("health-2", "health", {}),
    policy("life-1", "life", {}),
    policy("travel-1", "travel", { travel: { destinationScope: "Ευρώπη" } }),
    policy("travel-2", "travel", { travel: { destinationScope: "Ευρώπη" } }),
    policy("no-acord", "motor", null),
    // Two flats in one building: the address is equal to the last character,
    // the documents state different sizes (REVIEW.md M4).
    policy("flat-85", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 85 } }),
    policy("flat-120", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 120 } }),
    policy("flat-85-contents", "renters", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 85 } }),
    policy("flat-no-size", "home", { property: { address: "Ερμού 12, Αθήνα 105 63" } }),
    // A relative's car in a family wallet, on the SAME plate as yours.
    policy("their-yaris", "motor", { vehicle: { plateNumber: "ΙΚΧ-1234" } }, "relative"),
]

/** Pairs that MUST end up in different rows, whatever else happens. */
const NEVER_TOGETHER: Array<[string, string, string]> = [
    ["mask-1", "mask-2", "two plates the extractor could not read are not one car"],
    ["sentinel-1", "sentinel-2", "two sentinels are not one car"],
    ["glyph-el", "glyph-lat", "a Greek/Latin homoglyph pair can be two vehicles"],
    ["hyphen-a", "hyphen-b", "a separator variant is a prompt case, not a link"],
    ["pet-1", "pet-2", "a pet's name alone is a prompt case, not a link"],
    ["travel-1", "travel-2", "a destination is a category, not a thing"],
    ["health-1", "health-2", "health has no insured thing"],
    ["home-1", "home-other-city", "the same street in two cities is two homes"],
    ["yaris-1", "their-yaris", "another owner's car is not yours"],
    ["flat-85", "flat-120", "two flats at one address, of different stated sizes, are two homes"],
    ["flat-no-size", "flat-85", "a policy with no stated size cannot be placed in either flat"],
    ["flat-no-size", "flat-120", "a policy with no stated size cannot be placed in either flat"],
]

/** Every way a grouping can break the contract, as plain sentences. Empty = sound. */
function checkGroupingInvariants(input: readonly P[], result: AssetDerivation<P>): string[] {
    const problems: string[] = []
    const seen = new Map<string, number>()
    const rowOf = new Map<string, string>()
    for (const asset of result.assets) {
        if (asset.policies.length === 0) problems.push(`asset ${asset.id} has no policy`)
        for (const p of asset.policies) {
            seen.set(p.id, (seen.get(p.id) ?? 0) + 1)
            rowOf.set(p.id, `asset:${asset.id}`)
        }
    }
    for (const p of result.ungrouped) {
        seen.set(p.id, (seen.get(p.id) ?? 0) + 1)
        rowOf.set(p.id, `alone:${p.id}`)
    }
    // Count conservation and individual reachability (spec §2.1, §2.2).
    for (const p of input) {
        const n = seen.get(p.id) ?? 0
        if (n !== 1) problems.push(`policy ${p.id} appears ${n} times, not once`)
    }
    if (seen.size !== input.length) problems.push(`${seen.size} policies out for ${input.length} in`)
    // Never merge what nothing proves is one thing (spec §3; STEP0 §3.4).
    for (const [a, b, why] of NEVER_TOGETHER) {
        if (rowOf.get(a) !== undefined && rowOf.get(a) === rowOf.get(b)) problems.push(`merged ${a} with ${b}: ${why}`)
    }
    // An asset's name is never a mask or a sentinel.
    for (const asset of result.assets) {
        for (const text of [asset.identifier, asset.description ?? ""]) {
            if (/XXXX|\?\?\?\?|PENDING|Unknown Insurer/i.test(text)) problems.push(`asset ${asset.id} is named «${text}»`)
        }
    }
    // Ids are what links point at: unique, and never the identifier itself.
    const ids = result.assets.map((a) => a.id)
    if (new Set(ids).size !== ids.length) problems.push("two assets share an id")
    for (const asset of result.assets) {
        if (!/^a[a-z0-9]+$/.test(asset.id)) problems.push(`asset id «${asset.id}» is not an opaque token`)
    }
    return problems
}

// ── PROBES: three groupers that each make one forbidden mistake ─────────────
/** Keys on the raw displayed identifier — so masks and sentinels become "one car". */
function probeGroupsOnRawIdentifier(policies: readonly P[]): AssetDerivation<P> {
    const groups = new Map<string, P[]>()
    const ungrouped: P[] = []
    for (const p of policies) {
        const acord = (p.acordData ?? {}) as Record<string, any>
        const raw = acord.vehicle?.plateNumber ?? acord.property?.address ?? acord.pet?.name ?? null
        if (!raw) { ungrouped.push(p); continue }
        const key = `${p.ownerKey}|${String(raw).trim().toLowerCase()}`
        groups.set(key, [...(groups.get(key) ?? []), p])
    }
    return {
        assets: [...groups.entries()].map(([key, ps], i) => ({ id: `a${i}`, type: "vehicle" as const, identifier: key.split("|")[1], description: null, detail: null, floorArea: null, policies: ps })),
        ungrouped,
    }
}

/** Forgets the owner — a relative's car is folded into yours. */
function probeIgnoresOwner(policies: readonly P[]): AssetDerivation<P> {
    return deriveAssets(policies.map((p) => ({ ...p, ownerKey: "everyone" })))
}

/** Shows one policy per asset — "three policies on this car" becomes one. */
function probeDropsMembers(policies: readonly P[]): AssetDerivation<P> {
    const real = deriveAssets(policies)
    return { assets: real.assets.map((a) => ({ ...a, policies: a.policies.slice(0, 1) })), ungrouped: real.ungrouped }
}

/** Links homes on the address alone — two flats in one building become one home (REVIEW.md M4). */
function probeLinksOnAddressAlone(policies: readonly P[]): AssetDerivation<P> {
    const strip = (p: P): P => {
        const acord = p.acordData as Record<string, any> | null
        if (!acord?.property) return p
        return { ...p, acordData: { ...acord, property: { address: acord.property.address } } }
    }
    return deriveAssets(policies.map(strip))
}

describe("the grouping checker is proven red before it is trusted", () => {
    it("catches a grouper that makes one home of two flats at one address", () => {
        expect(checkGroupingInvariants(HOUSEHOLD, probeLinksOnAddressAlone(HOUSEHOLD))).toContain(
            "merged flat-85 with flat-120: two flats at one address, of different stated sizes, are two homes"
        )
    })

    it("catches a grouper that keys on the raw identifier (masks and sentinels become one car)", () => {
        const problems = checkGroupingInvariants(HOUSEHOLD, probeGroupsOnRawIdentifier(HOUSEHOLD))
        expect(problems.some((p) => p.includes("merged mask-1 with mask-2"))).toBe(true)
        expect(problems.some((p) => p.includes("merged sentinel-1 with sentinel-2"))).toBe(true)
        expect(problems.some((p) => p.includes("merged pet-1 with pet-2"))).toBe(true)
        expect(problems.some((p) => p.includes("is named"))).toBe(true)
    })

    it("catches a grouper that ignores whose policy it is", () => {
        expect(checkGroupingInvariants(HOUSEHOLD, probeIgnoresOwner(HOUSEHOLD))).toContain(
            "merged yaris-1 with their-yaris: another owner's car is not yours"
        )
    })

    it("catches a grouper that hides policies behind the group", () => {
        const problems = checkGroupingInvariants(HOUSEHOLD, probeDropsMembers(HOUSEHOLD))
        expect(problems.some((p) => /appears 0 times/.test(p))).toBe(true)
    })
})

describe("deriveAssets", () => {
    const result = deriveAssets(HOUSEHOLD)
    const assetOf = (id: string) => result.assets.find((a) => a.policies.some((p) => p.id === id))

    it("holds every invariant on the household", () => {
        expect(checkGroupingInvariants(HOUSEHOLD, result)).toEqual([])
    })

    it("one car with three policies is ONE asset, across whitespace, case and child branches", () => {
        const yaris = assetOf("yaris-1")!
        expect(yaris.policies.map((p) => p.id)).toEqual(["yaris-1", "yaris-2", "yaris-3"])
        expect(yaris.type).toBe("vehicle")
        expect(yaris.identifier).toBe("ΙΚΧ-1234")
        expect(yaris.description).toBe("Toyota Yaris")
    })

    it("takes the name from whichever document gives one", () => {
        const reordered = deriveAssets([HOUSEHOLD[1], HOUSEHOLD[0]])
        expect(reordered.assets).toHaveLength(1)
        expect(reordered.assets[0].description).toBe("Toyota Yaris")
    })

    it("a home is one asset on the FULL address; a renters policy is the same home", () => {
        const home = assetOf("home-1")!
        expect(home.policies.map((p) => p.id)).toEqual(["home-1", "home-2"])
        expect(home.type).toBe("property")
        // The row shows the street line, as the wallet card does.
        expect(home.identifier).toBe("Λεωφόρος Κηφισίας 123")
        expect(assetOf("home-other-city")!.id).not.toBe(home.id)
    })

    // ── REVIEW.md M4 ────────────────────────────────────────────────────────
    it("two flats at one address are two homes; policies stating the same size are one", () => {
        expect(assetOf("flat-85")!.policies.map((p) => p.id)).toEqual(["flat-85", "flat-85-contents"])
        expect(assetOf("flat-120")!.policies.map((p) => p.id)).toEqual(["flat-120"])
        // No size stated: it could be either flat, so it is neither.
        expect(assetOf("flat-no-size")!.policies.map((p) => p.id)).toEqual(["flat-no-size"])
        const ids = ["flat-85", "flat-120", "flat-no-size"].map((id) => assetOf(id)!.id)
        expect(new Set(ids).size).toBe(3)
        // Same street, same locality — the size is what tells the rows apart on screen.
        expect([assetOf("flat-85")!.detail, assetOf("flat-85")!.floorArea]).toEqual(["Αθήνα 105 63", 85])
        expect([assetOf("flat-120")!.detail, assetOf("flat-120")!.floorArea]).toEqual(["Αθήνα 105 63", 120])
        expect([assetOf("flat-no-size")!.detail, assetOf("flat-no-size")!.floorArea]).toEqual(["Αθήνα 105 63", null])
    })

    it("the size only ever SPLITS: one stated size at an address changes nothing", () => {
        const one = deriveAssets([
            policy("a", "home", { property: { address: "Σόλωνος 5, Αθήνα", squareMeters: 70 } }),
            policy("b", "home", { property: { address: "Σόλωνος 5, Αθήνα" } }),
            policy("c", "renters", { property: { address: "Σόλωνος 5, Αθήνα", squareMeters: 70 } }),
        ])
        expect(one.assets).toHaveLength(1)
        expect(one.assets[0].policies.map((p) => p.id)).toEqual(["a", "b", "c"])
        // Nothing was split, so the size is not part of the row's name.
        expect([one.assets[0].detail, one.assets[0].floorArea]).toEqual(["Αθήνα", null])
        // Nonsense sizes are not sizes.
        const odd = deriveAssets([
            policy("a", "home", { property: { address: "Σόλωνος 5, Αθήνα", squareMeters: 0 } }),
            policy("b", "home", { property: { address: "Σόλωνος 5, Αθήνα", squareMeters: "85" } }),
            policy("c", "home", { property: { address: "Σόλωνος 5, Αθήνα", squareMeters: -3 } }),
        ])
        expect(odd.assets).toHaveLength(1)
    })

    // ── REVIEW-2 m-D ────────────────────────────────────────────────────────
    it("«85» on one document and «85,4» on another is one flat read twice, not two homes", () => {
        const noisy = deriveAssets([
            policy("a", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 85 } }),
            policy("b", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 85.4 } }),
        ])
        expect(noisy.assets).toHaveLength(1)
        expect(noisy.assets[0].policies.map((p) => p.id)).toEqual(["a", "b"])
        expect(noisy.assets[0].floorArea).toBeNull()
        // A whole metre apart is still two stated sizes, and the split shows whole metres.
        const apart = deriveAssets([
            policy("a", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 85.4 } }),
            policy("b", "home", { property: { address: "Ερμού 12, Αθήνα 105 63", squareMeters: 97 } }),
        ])
        expect(apart.assets.map((asset) => asset.floorArea)).toEqual([85, 97])
    })

    it("two homes on streets of one name carry the locality that tells them apart", () => {
        expect(assetOf("home-1")!.identifier).toBe(assetOf("home-other-city")!.identifier)
        expect(assetOf("home-1")!.detail).toBe("Αθήνα 115 23")
        expect(assetOf("home-other-city")!.detail).toBe("Λάρισα")
        // Only a home has one.
        expect(assetOf("yaris-1")!.detail).toBeNull()
        expect(deriveAssets([policy("x", "home", { property: { address: "Πλατεία Συντάγματος" } })]).assets[0].detail).toBeNull()
    })

    it("«Unknown», «Άγνωστο» and a dash are not a make or a model", () => {
        const named = (vehicle: Record<string, unknown>) =>
            deriveAssets([policy("v", "motor", { vehicle: { plateNumber: "ΡΟΔ-1111", ...vehicle } })]).assets[0].description
        expect(named({ make: "Unknown", model: "Yaris" })).toBe("Yaris")
        expect(named({ make: "Άγνωστο", model: "ΑΓΝΩΣΤΟ" })).toBeNull()
        expect(named({ make: "N/A", model: "—" })).toBeNull()
        expect(named({ make: "(XXXX)", model: "Corolla" })).toBe("Corolla")
        expect(named({ make: "Toyota", model: "Corolla" })).toBe("Toyota Corolla")
    })

    // ── REVIEW-2 m-C ────────────────────────────────────────────────────────
    it("documents on one plate that disagree about the car are named by the plate, not by whichever came first", () => {
        const dispute = (...names: Array<[string, string] | null>) =>
            deriveAssets(names.map((name, i) => policy(`p${i}`, "motor", { vehicle: { plateNumber: "ΡΟΔ-2222", ...(name ? { make: name[0], model: name[1] } : {}) } }))).assets
        const disputed = dispute(["Toyota", "Yaris"], ["Toyota", "Auris"])
        expect(disputed).toHaveLength(1)
        expect(disputed[0].policies).toHaveLength(2)
        expect(disputed[0].description).toBeNull()
        expect(disputed[0].identifier).toBe("ΡΟΔ-2222")
        // Order does not decide it, and a third document cannot bring a name back.
        expect(dispute(["Toyota", "Auris"], ["Toyota", "Yaris"])[0].description).toBeNull()
        expect(dispute(["Toyota", "Yaris"], ["Toyota", "Auris"], ["Toyota", "Yaris"])[0].description).toBeNull()
        // Agreement, in any letter case, and silence are not a dispute.
        expect(dispute(["Toyota", "Yaris"], ["TOYOTA", "YARIS"], null)[0].description).toBe("Toyota Yaris")
    })

    it("each pet policy is its own row, both still called by the pet's name", () => {
        expect(assetOf("pet-1")!.policies).toHaveLength(1)
        expect(assetOf("pet-2")!.policies).toHaveLength(1)
        expect(assetOf("pet-1")!.identifier).toBe("Μαξ")
        expect(assetOf("pet-2")!.identifier).toBe("Μαξ")
    })

    it("a vessel is named by its name and identified by its registry number", () => {
        const boat = assetOf("boat-1")!
        expect(boat.type).toBe("vessel")
        expect(boat.description).toBe("Αφροδίτη")
        expect(boat.identifier).toBe("ΛΠ-4521")
    })

    it("everything without a readable subject stands alone, in the order given", () => {
        expect(result.ungrouped.map((p) => p.id)).toEqual([
            "mask-1", "mask-2", "sentinel-1", "sentinel-2",
            "health-1", "health-2", "life-1", "travel-1", "travel-2", "no-acord",
        ])
    })

    it("orders assets by type, then by first appearance", () => {
        expect(result.assets.map((a) => a.type)).toEqual([
            "vehicle", "vehicle", "vehicle", "vehicle", "vehicle", "vehicle", "vehicle",
            "property", "property", "property", "property", "property", "pet", "pet", "vessel",
        ])
        expect(result.assets[0].policies[0].id).toBe("yaris-1")
    })

    it("gives the same asset the same id on every surface, and a different owner a different one", () => {
        const again = deriveAssets([...HOUSEHOLD].reverse())
        const idOf = (r: AssetDerivation<P>, policyId: string) => r.assets.find((a) => a.policies.some((p) => p.id === policyId))!.id
        expect(idOf(again, "yaris-2")).toBe(idOf(result, "yaris-1"))
        expect(idOf(result, "their-yaris")).not.toBe(idOf(result, "yaris-1"))
        // The id is a hash: it does not carry the plate into a URL.
        expect(idOf(result, "yaris-1")).not.toMatch(/1234|ικχ/i)
    })

    it("never shows an identifier the wallet row would not show", () => {
        for (const asset of result.assets) {
            expect(asset.identifier).toBe(policyAssetIdentifier(asset.policies[0]))
        }
    })

    it("an empty wallet derives nothing", () => {
        expect(deriveAssets([])).toEqual({ assets: [], ungrouped: [] })
    })
})

describe("irregular documents never throw", () => {
    // What extraction can hand back when a document is odd. The arrangement is
    // additive; none of these may take a page down (see assets-flag.ts).
    const ODD: unknown[] = [
        null, undefined, "a string", 42, [], [{ vehicle: {} }], {},
        { vehicle: null }, { vehicle: "ΙΚΧ-1234" }, { vehicle: { plateNumber: 1234 } },
        { vehicle: { plateNumber: ["ΙΚΧ-1234"] } }, { vehicle: { plateNumber: {}, make: 7, model: null } },
        { property: { address: null } }, { property: { address: 12 } }, { property: [] },
        { pet: { name: {} } }, { marineVessel: { registryNumber: false, name: 3 } },
    ]
    const LINES = ["motor", "home", "pet", "boat", "marine_hull", "health", "", "nonsense", null, undefined]

    it("for every odd shape on every line of business", () => {
        let n = 0
        const input: P[] = []
        for (const acordData of ODD) {
            for (const lineOfBusiness of LINES) {
                input.push({ id: `odd-${n++}`, lineOfBusiness: lineOfBusiness as any, acordData, ownerKey: "me" })
            }
        }
        const result = deriveAssets(input)
        const out = result.assets.reduce((sum, asset) => sum + asset.policies.length, 0) + result.ungrouped.length
        expect(out).toBe(input.length)
        for (const asset of result.assets) expect(typeof asset.identifier).toBe("string")
    })
})
