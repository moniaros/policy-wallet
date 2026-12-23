/**
 * PW-ASSET-01, Stage 1 — the household is made of things, not policies.
 *
 * DERIVED, NOT STORED. This groups the policies a viewer can already read into
 * the things they insure — «το Yaris», «το σπίτι στην Ερμού» — at render time.
 * Nothing is persisted, so a wrong grouping is a display bug and never a data
 * migration: turning the `wallet.assets` flag off undoes all of it
 * (docs/transformation/ASSET-REFRAME-SPEC.md §1; STEP0 amendment A1).
 *
 * ONE DEFINITION OF "THE SAME THING". Two policies are one asset only when
 * `policyAssetSubjectKey` — the key `duplicate_coverage_*` already acts on —
 * is byte-equal for the same owner. This module does not read a plate, an
 * address or a registry number itself, and must not start to: a second map is
 * how two masked plates once became "one vehicle insured twice"
 * (tests/unit/asset-subject-single-path.test.ts). It may only make the grouping
 * STRICTER than the key, never looser.
 *
 * EVERYTHING UNCERTAIN STAYS SEPARATE. A missing, masked or sentinel identifier
 * is the absence of a subject, so that policy stands alone. So does every case
 * STEP0 §3.4 calls a *prompt*: a plate that differs only by a separator, a
 * Greek/Latin homoglyph pair, a pet known only by its name. Stage 2 will ask
 * the owner; Stage 1 has nowhere to keep the answer, so it does not guess.
 * A list that is merely longer is better than one that says two unrelated
 * contracts cover one car.
 */
import {
    containsPlaceholderText,
    policyAssetFloorArea,
    policyAssetIdentifier,
    policyAssetLocality,
    policyAssetSubjectKey,
    type PolicyAssetIdentitySource,
} from '@/lib/wallet/policy-identity'
import { isUnreadableValue } from '@/lib/wallet/unreadable-value'

export type AssetType = 'vehicle' | 'property' | 'pet' | 'vessel'

/** The order type groups render in. */
export const ASSET_TYPE_ORDER: readonly AssetType[] = ['vehicle', 'property', 'pet', 'vessel']

/**
 * The asset type IS the subject key's prefix, so "what kind of thing" can never
 * disagree with "which thing": a policy has a type exactly when it has a key.
 */
const TYPE_BY_SUBJECT_PREFIX: Readonly<Record<string, AssetType>> = {
    plate: 'vehicle',
    address: 'property',
    pet: 'pet',
    vessel: 'vessel',
}

/**
 * Types whose key is not strong enough to link two policies on its own.
 *
 * A pet's key is its NAME. STEP0 §3.4 links pets on a microchip and treats a
 * name-only match as a prompt — two dogs called «Μαξ» in one household is
 * unusual, but a wrong merge puts one animal's cover under another's. Until a
 * prompt can be answered and stored, each pet policy is its own row.
 */
const NEVER_LINKED_ON_KEY: ReadonlySet<AssetType> = new Set<AssetType>(['pet'])

export interface AssetPolicySource extends PolicyAssetIdentitySource {
    id: string
    /**
     * Whose policy this is. Two owners' policies are never one asset, even on
     * an equal key (§3.4: "same owner") — a family wallet lists a relative's
     * car beside your own. Omit it when every policy has the same owner.
     */
    ownerKey?: string | null
}

export interface DerivedAsset<P extends AssetPolicySource = AssetPolicySource> {
    /**
     * Stable for the same owner and subject, and safe to put in a URL or a DOM
     * id: a hash, never the plate or the address itself.
     */
    id: string
    type: AssetType
    /** The identifier as the wallet row shows it: plate, street line, pet name, registry number. */
    identifier: string
    /** A friendlier name when a document gives one («Toyota Yaris», a vessel's name); otherwise null. */
    description: string | null
    /** A home's locality («Αθήνα 115 23»), so two homes on streets of one name can be told apart; otherwise null. */
    detail: string | null
    /**
     * Whole square metres — set ONLY when it is what tells this home from
     * another at the same address. The view words it («85 τ.μ.» / «85 m²»).
     */
    floorArea: number | null
    /** In the order they were given. Never empty. */
    policies: P[]
}

export interface AssetDerivation<P extends AssetPolicySource = AssetPolicySource> {
    /** Type order first, then the order each asset's first policy was given in. */
    assets: DerivedAsset<P>[]
    /**
     * Policies that insure no single thing (health, life, travel…), or whose
     * identifier was not read. Each one stands alone.
     */
    ungrouped: P[]
}

/** cyrb53 — a small, well-distributed string hash. Not a secret; only an opaque, stable id. */
function hash53(text: string): string {
    let h1 = 0xdeadbeef
    let h2 = 0x41c6ce57
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i)
        h1 = Math.imul(h1 ^ ch, 2654435761)
        h2 = Math.imul(h2 ^ ch, 1597334677)
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** What a document writes when it has nothing to write. Not a name. */
const SAYS_NOTHING = /^(unknown|n\/?a|none|άγνωστ[οηα]ς?|αγνωστ[οηα]ς?|[-–—.]+)$/iu

/** A document value fit to show as a name: not empty, not a sentinel, not the extractor's mask, not "unknown". */
function readableText(value: unknown): string | null {
    if (typeof value !== 'string') return null
    const text = value.trim()
    if (!text) return null
    if (containsPlaceholderText(text) || isUnreadableValue(text) || SAYS_NOTHING.test(text)) return null
    return text
}

/** What the owner calls it, when the document says: make and model, or a vessel's name. */
export function describeAsset(type: AssetType, policy: PolicyAssetIdentitySource): string | null {
    const acord = (policy.acordData ?? null) as Record<string, any> | null
    if (!acord || typeof acord !== 'object') return null
    if (type === 'vehicle') {
        const parts = [readableText(acord.vehicle?.make), readableText(acord.vehicle?.model)].filter(Boolean)
        return parts.length ? parts.join(' ') : null
    }
    if (type === 'vessel') return readableText(acord.marineVessel?.name)
    return null
}

/**
 * Group policies into the things they insure. Pure: same input, same output,
 * no clock, no I/O.
 *
 * Conservation holds by construction and is asserted in
 * tests/unit/asset-derivation.test.ts: every policy given appears exactly once,
 * either inside one asset or in `ungrouped`.
 */
export function deriveAssets<P extends AssetPolicySource>(policies: readonly P[]): AssetDerivation<P> {
    const candidates: Array<{ policy: P; type: AssetType; identifier: string; base: string; size: number | null }> = []
    const ungrouped: P[] = []
    // A postal address does not identify a flat: the schema holds no floor or
    // unit, and two flats in one building — the ordinary Greek πολυκατοικία —
    // share their address to the last character. Two documents at one address
    // that state DIFFERENT sizes are provably two homes, and that is what
    // splits them (REVIEW.md M4). It only ever splits: policies that state the
    // same size, or no size, still group on the address — and may be two flats
    // (RESULT §8). Sizes are compared in WHOLE square metres: «85» on one
    // document and «85,4» on another is one flat read twice, not two homes
    // (REVIEW-2 m-D).
    const sizesAtAddress = new Map<string, Set<number>>()

    for (const policy of policies) {
        const subject = policyAssetSubjectKey(policy)
        const type = subject ? TYPE_BY_SUBJECT_PREFIX[subject.slice(0, subject.indexOf(':'))] : undefined
        // The identifier is what the row shows. A subject with nothing to show
        // would be an asset the owner cannot recognise, so it is not one.
        const identifier = subject && type ? policyAssetIdentifier(policy) : null
        if (!subject || !type || !identifier) {
            ungrouped.push(policy)
            continue
        }
        const base = `${policy.ownerKey ?? ''}|${subject}`
        const stated = type === 'property' ? policyAssetFloorArea(policy) : null
        const size = stated !== null && Math.round(stated) > 0 ? Math.round(stated) : null
        if (size !== null) {
            if (!sizesAtAddress.has(base)) sizesAtAddress.set(base, new Set())
            sizesAtAddress.get(base)!.add(size)
        }
        candidates.push({ policy, type, identifier, base, size })
    }

    const byLink = new Map<string, DerivedAsset<P>>()
    // Assets whose documents disagree about what the thing is called.
    const nameDisputed = new Set<DerivedAsset<P>>()
    const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0
    const usedIds = new Set<string>()
    for (const { policy, type, identifier, base, size } of candidates) {
        let link = base
        const sharedAddress = (sizesAtAddress.get(base)?.size ?? 0) > 1
        if (NEVER_LINKED_ON_KEY.has(type)) {
            link = `${base}|${policy.id}`
        } else if (sharedAddress) {
            // Two homes are known to share this address. A policy that states
            // its size goes with that size; one that does not cannot be placed
            // in either, so it stands as its own row.
            link = size !== null ? `${base}|${size}τμ` : `${base}|${policy.id}`
        }

        let asset = byLink.get(link)
        if (!asset) {
            let id = `a${hash53(link)}`
            while (usedIds.has(id)) id += 'x'
            usedIds.add(id)
            asset = {
                id, type, identifier,
                description: describeAsset(type, policy),
                detail: type === 'property' ? policyAssetLocality(policy) : null,
                floorArea: sharedAddress ? size : null,
                policies: [],
            }
            byLink.set(link, asset)
        } else if (!nameDisputed.has(asset)) {
            const named = describeAsset(type, policy)
            if (!asset.description) {
                // The first document may not name the car; a later one may.
                asset.description = named
            } else if (named && !sameName(named, asset.description)) {
                // Two documents on one plate that call the car different things
                // («Toyota Yaris», «Toyota Auris»). The plate is what links them
                // and the plate is what the row is called: asserting one
                // document's name over the other's would hide the one sign that
                // a plate was misread or re-issued (REVIEW-2 m-C).
                asset.description = null
                nameDisputed.add(asset)
            }
        }
        asset.policies.push(policy)
    }

    const assets = [...byLink.values()]
    // Stable: Array.prototype.sort keeps first-appearance order within a type.
    assets.sort((a, b) => ASSET_TYPE_ORDER.indexOf(a.type) - ASSET_TYPE_ORDER.indexOf(b.type))
    return { assets, ungrouped }
}
