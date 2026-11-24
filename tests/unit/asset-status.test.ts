/**
 * PW-ASSET-01 Stage 1 — what an asset may say about its cover.
 *
 * ABSENCE IS NOT REASSURANCE (CLAUDE.md), applied to a group of policies: the
 * green statement «Σε ισχύ έως …» may only come from a policy whose OWN pill
 * says it is in force, on an end date that was actually read. Everything else —
 * a record that needs review, an unread end date, a document still being read
 * or never analysed, a policy that ends sooner — is counted beside it.
 *
 * WHAT THIS WALKS: every household of up to four policies drawn from every
 * per-policy state the wallet can produce (11 states → 16,104 households),
 * compared FIELD FOR FIELD with `expected()` — a second statement of the rules,
 * written from the specification rather than from the resolver.
 *
 * WHY A FULL COMPARISON. The first version of this file used a one-directional
 * checker ("never claims more than is true"), which a resolver answering
 * «unknown» to everything passed, and which hard-coded `action_needed` as "in
 * force" — encoding the defect it existed to catch (REVIEW.md C1, M8). Six
 * probe resolvers are committed below; each makes one of the mistakes this
 * guards against, and each must differ from the specification on a household
 * named in the test.
 *
 * WHAT IT CLAIMS: the statement and its counts, not the wording — the words are
 * pinned in asset-view.test.ts against the real Greek bundle.
 */
import { describe, expect, it } from "vitest"
import { resolveAssetStatus, type AssetMemberStatus, type AssetStatus } from "@/lib/assets/asset-status"

const DAY = 86_400_000
const at = (days: number) => new Date(Date.UTC(2027, 0, 1) + days * DAY)

/** Every state a policy row can be in, as `getPolicyStatusView` reports it. */
const STATES: Record<string, AssetMemberStatus> = {
    active: { key: "active", endDate: at(200), daysUntilExpiry: 200, analysed: true },
    activeLater: { key: "active", endDate: at(300), daysUntilExpiry: 300 },
    // Typed in by hand, never analysed: its own pill is green, and the row says so beside it.
    activeNeverAnalysed: { key: "active", endDate: at(250), daysUntilExpiry: 250, analysed: false },
    // A failed or partial extraction, or a placeholder identity. Its end date
    // may be the ingestion default (upload day + 365).
    actionNeeded: { key: "action_needed", endDate: at(120), daysUntilExpiry: 120, analysed: false },
    expiringSoon: { key: "expiring_soon", endDate: at(25), daysUntilExpiry: 25, analysed: true },
    expiringSooner: { key: "expiring_soon", endDate: at(5), daysUntilExpiry: 5, analysed: true },
    expired: { key: "expired", endDate: at(-40), daysUntilExpiry: -40, analysed: true },
    cancelled: { key: "cancelled", endDate: null, daysUntilExpiry: null },
    // resolvePolicyLifecycle hands a cancelled policy the end date it was
    // SCHEDULED to run to — here, still in the future.
    cancelledScheduled: { key: "cancelled", endDate: at(150), daysUntilExpiry: 150 },
    unknownDuration: { key: "unknown_duration", endDate: null, daysUntilExpiry: null, analysed: true },
    // Being read now: "never analysed" is not said of a document in the queue.
    analyzing: { key: "analyzing", endDate: null, daysUntilExpiry: null, analysed: false },
}

const time = (member: AssetMemberStatus): number => (member.endDate as Date).getTime()

/**
 * THE SPECIFICATION, restated. Not a copy of the resolver: it decides "expiring"
 * by asking whether EVERY speaking policy is inside the window, where the
 * resolver asks about the last one to end.
 */
function expected(members: readonly AssetMemberStatus[]): AssetStatus {
    const count = (test: (m: AssetMemberStatus) => boolean) => members.filter(test).length
    const said = {
        total: members.length,
        needsReview: count((m) => m.key === "action_needed"),
        unreadableEnd: count((m) => m.key === "unknown_duration"),
        analysing: count((m) => m.key === "analyzing"),
        notAnalysed: count((m) => m.analysed === false && m.key !== "analyzing"),
        date: null as Date | null,
        daysUntil: null as number | null,
        nextEnd: null as Date | null,
        endingSoon: 0,
        endingSooner: 0,
    }

    // Only a policy whose own pill is «ΕΝΕΡΓΟ» or «ΛΗΓΕΙ ΣΥΝΤΟΜΑ» speaks for the asset.
    const speakers = members.filter(
        (m) => (m.key === "active" || m.key === "expiring_soon") && m.endDate !== null && m.daysUntilExpiry !== null
    )
    if (speakers.length > 0) {
        const lastEnd = new Date(Math.max(...speakers.map(time)))
        const nextEnd = new Date(Math.min(...speakers.map(time)))
        const furthest = Math.max(...speakers.map((m) => m.daysUntilExpiry as number))
        if (speakers.every((m) => m.key === "expiring_soon")) {
            return {
                ...said, key: "expiring", date: lastEnd, nextEnd, daysUntil: furthest, statedOf: speakers.length,
                endingSooner: speakers.filter((m) => (m.daysUntilExpiry as number) < furthest).length,
            }
        }
        return {
            ...said, key: "in_force", date: lastEnd, nextEnd, statedOf: speakers.length,
            endingSoon: speakers.filter((m) => m.key === "expiring_soon").length,
        }
    }

    if (said.needsReview > 0) return { ...said, key: "needs_review", statedOf: said.needsReview }

    const ended = members.filter((m) => m.key === "expired" || m.key === "cancelled")
    if (ended.length > 0) {
        const everyOneExpired = ended.every((m) => m.key === "expired")
        const dated = ended.filter((m) => m.endDate !== null)
        return {
            ...said, key: "expired", statedOf: ended.length,
            date: everyOneExpired && dated.length > 0 ? new Date(Math.max(...dated.map(time))) : null,
        }
    }

    return { ...said, key: "unknown", statedOf: members.length }
}

function* households(max: number): Generator<AssetMemberStatus[]> {
    const states = Object.values(STATES)
    function* rec(prefix: AssetMemberStatus[]): Generator<AssetMemberStatus[]> {
        if (prefix.length > 0) yield prefix
        if (prefix.length === max) return
        for (const state of states) yield* rec([...prefix, state])
    }
    yield* rec([])
}

// ── PROBES: resolvers that make the mistakes this exists to prevent ──────────
type Resolver = (members: readonly AssetMemberStatus[]) => AssetStatus

/** REVIEW.md C1 — admits `action_needed` as cover in force, as the first version did. */
const probeAdmitsNeedsReview: Resolver = (members) =>
    resolveAssetStatus(members.map((m) => (m.key === "action_needed" ? { ...m, key: "active" as const } : m)))

/** "In force" whenever any policy is not known to have ended — the reassurance defect. */
const probeAssumesCover: Resolver = (members) => {
    const real = resolveAssetStatus(members)
    const notEnded = members.filter((m) => m.key !== "expired" && m.key !== "cancelled")
    if (notEnded.length > 0 && real.key !== "in_force" && real.key !== "expiring") {
        return { ...real, key: "in_force", date: at(151), statedOf: notEnded.length }
    }
    return real
}

/** One expired policy makes the whole asset expired. */
const probeWorstWins: Resolver = (members) => {
    const real = resolveAssetStatus(members)
    return members.some((m) => m.key === "expired") ? { ...real, key: "expired", statedOf: members.length } : real
}

/** Dates an ending from ANY ended policy — a cancelled one's scheduled date included. */
const probeDatesFromCancelled: Resolver = (members) => {
    const real = resolveAssetStatus(members)
    if (real.key !== "expired") return real
    const dates = members.filter((m) => (m.key === "expired" || m.key === "cancelled") && m.endDate).map(time)
    return { ...real, date: dates.length ? new Date(Math.max(...dates)) : null }
}

/** REVIEW.md M2 — «Λήγει σε 25 ημέρες» with nothing about the policy that ends in 5. */
const probeHidesTheSoonerOne: Resolver = (members) => ({ ...resolveAssetStatus(members), endingSooner: 0 })

/** The answer a one-directional checker could not reject: say nothing, ever. */
const probeSaysNothing: Resolver = (members) => ({
    ...resolveAssetStatus(members), key: "unknown", date: null, daysUntil: null, nextEnd: null, statedOf: members.length, endingSoon: 0, endingSooner: 0,
})

describe("the specification is proven to reject each known mistake", () => {
    const cases: Array<[string, Resolver, AssetMemberStatus[]]> = [
        ["a failed extraction counted as cover in force", probeAdmitsNeedsReview, [STATES.actionNeeded]],
        ["'in force' over unread or unfinished documents", probeAssumesCover, [STATES.unknownDuration, STATES.analyzing]],
        ["one expired policy expiring the asset", probeWorstWins, [STATES.active, STATES.expired]],
        ["a cancelled policy's scheduled end date quoted as when cover ended", probeDatesFromCancelled, [STATES.cancelledScheduled]],
        ["a policy ending sooner hidden behind a later one", probeHidesTheSoonerOne, [STATES.expiringSooner, STATES.expiringSoon]],
        ["saying nothing when the documents do state the cover", probeSaysNothing, [STATES.active]],
    ]
    it.each(cases)("rejects %s", (_name, probe, household) => {
        expect(probe(household)).not.toEqual(expected(household))
        // …and the real resolver agrees with the specification on that same household.
        expect(resolveAssetStatus(household)).toEqual(expected(household))
    })
})

describe("resolveAssetStatus", () => {
    it("matches the specification, field for field, for every household of up to four policies", () => {
        let checked = 0
        for (const members of households(4)) {
            const actual = resolveAssetStatus(members)
            const wanted = expected(members)
            if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
                // Named, so a failure says which household.
                expect(actual, members.map((m) => `${m.key}@${m.daysUntilExpiry}`).join(" + ")).toEqual(wanted)
            }
            checked++
        }
        // 11 + 11² + 11³ + 11⁴ — the universe was actually walked.
        expect(checked).toBe(16_104)
    })

    it("is never greener than its policies: no policy with a green or ending-soon pill, no «in force»", () => {
        for (const members of households(3)) {
            const status = resolveAssetStatus(members)
            const speaks = members.some((m) => (m.key === "active" || m.key === "expiring_soon") && m.endDate !== null)
            if (!speaks) expect(["needs_review", "expired", "unknown"], members.map((m) => m.key).join(" + ")).toContain(status.key)
        }
    })

    // ── REVIEW.md C1 ────────────────────────────────────────────────────────
    it("a policy that needs review never makes the statement, however far off its end date", () => {
        expect(resolveAssetStatus([STATES.actionNeeded])).toMatchObject({
            key: "needs_review", date: null, statedOf: 1, total: 1, needsReview: 1,
        })
        // Beside an expired one it is still not cover in force.
        expect(resolveAssetStatus([STATES.actionNeeded, STATES.expired])).toMatchObject({
            key: "needs_review", date: null, statedOf: 1, total: 2,
        })
    })

    it("beside a readable policy it is counted, and left out of the numerator", () => {
        const status = resolveAssetStatus([STATES.active, STATES.actionNeeded])
        expect(status).toMatchObject({ key: "in_force", statedOf: 1, total: 2, needsReview: 1 })
        // The date is the readable policy's, not the later one on the record that needs review.
        expect(status.date).toEqual(at(200))
    })

    it("says when a document was never analysed — but not while it is being read", () => {
        expect(resolveAssetStatus([STATES.activeNeverAnalysed])).toMatchObject({ key: "in_force", notAnalysed: 1 })
        expect(resolveAssetStatus([STATES.analyzing])).toMatchObject({ key: "unknown", notAnalysed: 0, analysing: 1 })
        // Unknown is not "never": a page that did not load the field says nothing.
        expect(resolveAssetStatus([STATES.activeLater]).notAnalysed).toBe(0)
    })

    // ── the statement ───────────────────────────────────────────────────────
    it("one expired policy on a car with two live ones: in force, 2 of 3, never expired", () => {
        const status = resolveAssetStatus([STATES.active, STATES.activeLater, STATES.expired])
        expect(status).toMatchObject({ key: "in_force", statedOf: 2, total: 3, endingSoon: 0, endingSooner: 0 })
        expect(status.date).toEqual(at(300))
    })

    it("a later policy does not hide one that ends soon", () => {
        const status = resolveAssetStatus([STATES.active, STATES.expiringSoon])
        expect(status).toMatchObject({ key: "in_force", statedOf: 2, total: 2, endingSoon: 1 })
        expect(status.date).toEqual(at(200))
    })

    it("when the LAST cover ends inside the window, the asset is expiring, with the row's own day count", () => {
        expect(resolveAssetStatus([STATES.expiringSoon, STATES.expired])).toMatchObject({
            key: "expiring", daysUntil: 25, statedOf: 1, total: 2, endingSooner: 0,
        })
    })

    // ── REVIEW.md M2 ────────────────────────────────────────────────────────
    it("«ends in 25 days» does not hide the policy that ends in 5", () => {
        expect(resolveAssetStatus([STATES.expiringSooner, STATES.expiringSoon])).toMatchObject({
            key: "expiring", daysUntil: 25, statedOf: 2, total: 2, endingSooner: 1,
        })
        const today: AssetMemberStatus = { key: "expiring_soon", endDate: at(0), daysUntilExpiry: 0 }
        const thirty: AssetMemberStatus = { key: "expiring_soon", endDate: at(30), daysUntilExpiry: 30 }
        expect(resolveAssetStatus([today, thirty])).toMatchObject({ key: "expiring", daysUntil: 30, endingSooner: 1 })
        // Two that end on the same day: neither is "sooner".
        expect(resolveAssetStatus([STATES.expiringSoon, STATES.expiringSoon]).endingSooner).toBe(0)
    })

    it("knows when the NEXT of the stated cover ends, for a list to order by", () => {
        expect(resolveAssetStatus([STATES.activeLater, STATES.expiringSoon, STATES.active]).nextEnd).toEqual(at(25))
        expect(resolveAssetStatus([STATES.expiringSoon, STATES.expiringSooner]).nextEnd).toEqual(at(5))
        // A record that needs action, however near its date, is not stated cover.
        expect(resolveAssetStatus([STATES.active, { ...STATES.actionNeeded, endDate: at(3), daysUntilExpiry: 3 }]).nextEnd).toEqual(at(200))
        expect(resolveAssetStatus([STATES.expired]).nextEnd).toBeNull()
    })

    it("every policy expired: dated from the latest expiry", () => {
        const status = resolveAssetStatus([STATES.expired, { key: "expired", endDate: at(-5), daysUntilExpiry: -5 }])
        expect(status).toMatchObject({ key: "expired", statedOf: 2, total: 2 })
        expect(status.date).toEqual(at(-5))
    })

    it("a cancelled policy's scheduled end date is never quoted as when cover ended", () => {
        expect(resolveAssetStatus([STATES.cancelledScheduled])).toMatchObject({ key: "expired", date: null, statedOf: 1 })
        expect(resolveAssetStatus([STATES.expired, STATES.cancelledScheduled])).toMatchObject({ key: "expired", date: null, statedOf: 2 })
        expect(resolveAssetStatus([STATES.cancelled]).date).toBeNull()
    })

    it("an unread end date is counted, and never part of 'in force'", () => {
        expect(resolveAssetStatus([STATES.active, STATES.unknownDuration])).toMatchObject({
            key: "in_force", statedOf: 1, total: 2, unreadableEnd: 1,
        })
    })

    it("nothing read: unknown — whatever the count", () => {
        expect(resolveAssetStatus([STATES.unknownDuration])).toMatchObject({ key: "unknown", date: null })
        expect(resolveAssetStatus([STATES.analyzing, STATES.analyzing])).toMatchObject({ key: "unknown", analysing: 2 })
        expect(resolveAssetStatus([STATES.unknownDuration, STATES.analyzing])).toMatchObject({
            key: "unknown", unreadableEnd: 1, analysing: 1,
        })
    })

    it("an in-force key with no date cannot make the statement (defensive)", () => {
        const noDate: AssetMemberStatus = { key: "active", endDate: null, daysUntilExpiry: null }
        expect(resolveAssetStatus([noDate]).key).toBe("unknown")
    })

    it("accepts the ISO strings a client receives as well as Dates", () => {
        const iso: AssetMemberStatus = { key: "active", endDate: at(200).toISOString(), daysUntilExpiry: 200 }
        expect(resolveAssetStatus([iso]).date).toEqual(at(200))
    })
})
