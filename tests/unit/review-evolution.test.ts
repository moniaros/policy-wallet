import { describe, it, expect } from "vitest"
import { access, allows, confirmed, money, recordSchema, scheduleBucket, totals, day } from "@/lib/review/rules"
import { scenarioAllowance } from "@/lib/review/questions"
import { DEFAULT_ENTITLEMENT_LIMITS as limits } from "@/lib/pricing/plan-defaults"
import { signals } from "@/lib/review/signals"
import { renewalReview } from "@/lib/review/renewal"
import { explore } from "@/lib/review/scenarios"
import type { Overview } from "@/lib/review/service"

const sub = (tier: "free" | "plus" | "pro") => ({
    tier,
    status: "active",
    isPaid: tier !== "free",
    limits: limits[tier],
})
const free = access(sub("free")),
    plus = access(sub("plus")),
    family = access(sub("pro"))
describe("Personal review rights", () => {
    it("does not grant paid tools to a stale or Free session", () => {
        for (const k of [
            "settings",
            "member",
            "calendar",
            "receipt",
            "packet",
            "renewal",
            "paid",
            "claim",
        ] as const) {
            expect(allows(free, k)).toBe(false)
            expect(allows(access({ ...sub("pro"), isPaid: false }), k)).toBe(false)
            expect(allows(family, k)).toBe(true)
        }
        expect(allows(plus, "claim")).toBe(true)
        expect(allows(plus, "calendar")).toBe(false)
        expect(allows(plus, "packet")).toBe(false)
        expect(access({ ...sub("plus"), limits: { ...limits.plus, notifications: false } }).monitor).toBe(false)
    })
    it("bounds the scenario allowance and forbids grant expansion", () => {
        expect(scenarioAllowance(sub("free"), true, "1")).toBe(0)
        expect(scenarioAllowance(sub("plus"), false, "1")).toBe(0)
        expect(scenarioAllowance(sub("plus"), true, "2")).toBe(2)
        for (const v of ["0", "-1", "4", "forever"]) expect(scenarioAllowance(sub("plus"), true, v)).toBe(0)
    })
    it("validates real dates and amounts, and keeps currencies separate", () => {
        expect(day.safeParse("2025-02-29").success).toBe(false)
        expect(money("0,29")).toBe(29)
        for (const s of ["", "-2", "1.234", "1e4", "NaN"]) expect(money(s)).toBeUndefined()
        expect(
            totals([
                { currency: "EUR", cents: 11 },
                { currency: "USD", cents: 12 },
                { currency: "EUR", cents: 13 },
            ]),
        ).toEqual([
            { currency: "EUR", cents: 24 },
            { currency: "USD", cents: 12 },
        ])
        const d = {
            kind: "renewal",
            date: "2026-01-01",
            end: "2026-01-31",
            outcome: "negotiated",
            currency: "EUR",
            offer: 65000,
            accepted: 63250,
            note: "",
        } as const
        expect(confirmed(d)).toBe(1750)
        expect(confirmed({ ...d, outcome: "considering" })).toBeNull()
        expect(confirmed({ ...d, accepted: 0 })).toBeNull()
        expect(recordSchema.safeParse({ ...d, currency: "XYZ" }).success).toBe(false)
    })
    it("uses Athens calendar buckets across the year boundary", () => {
        expect(scheduleBucket("weekly", "2027-01-03")).toBe("2026-12-28")
        expect(scheduleBucket("monthly", "2027-01-03")).toBe("2027-01")
        expect(scheduleBucket("off", "2027-01-03")).toBeNull()
    })
    it("suppresses empty, already scheduled and unverified findings", () => {
        const base = {
            active: [],
            plan: [],
            benefits: [],
            records: [],
            permission: family,
            today: "2026-01-01",
        } as unknown as Overview
        expect(signals(base)).toHaveLength(0)
        const b = {
            item: { id: "benefit", kind: "benefit", state: "documented" },
            policy: { label: "X" },
            deadline: "2026-01-09",
            boundary: "period",
        }
        const check = (patch: object, lead = 30) =>
            signals({ ...base, plan: [{ ...b, ...patch }] as Overview["plan"] }, lead)
        expect(check({})).toHaveLength(1)
        for (const patch of [
            { boundary: "expiry" },
            { stale: true },
            { reminder: "2026-01-02" },
            { item: { ...b.item, state: "clarify" } },
            { deadline: "2025-12-31" },
        ])
            expect(check(patch)).toHaveLength(0)
        expect(check({}, 7)).toHaveLength(0)
    })
})

function term(y: number, amount: number, vin = "vin-a", insured = "a") {
    return {
        id: String(y),
        uploadedAt: new Date(),
        documentKind: "policy_schedule",
        effectiveFrom: new Date(y + "-01-01"),
        extractionCache: {
            extraction: {
                acordData: {
                    policy: {
                        policyNumber: "PH-100",
                        premiumFrequency: "annual",
                        expirationDate: y + "-12-31",
                        premium: { amount, currency: "EUR" },
                    },
                    vehicle: { vin, deductible: y === 2026 ? 150 : 100 },
                    insured: { name: insured },
                    perksAndBenefits: y === 2026 ? [{ name: { en: "Dental", el: "Οδοντιατρική" } }] : [],
                    coverages: [],
                },
            },
        },
    }
}
it("explains an evidenced difference and blocks a changed vehicle or insured person", () => {
    const a = term(2025, 575),
        b = term(2026, 632.5)
    const result = renewalReview([a, b], "PH-100", "en")
    expect(result.summary).toContain("10%")
    expect(result.h.change?.amount).toBe(57.5)
    expect(result.changes.join(" ")).toMatch(/Deductible.*100.*150.*Dental/)
    for (const c of [term(2026, 632.5, "new"), term(2026, 632.5, "vin-a", "new"), { ...b, supersededById: "new" }])
        expect(renewalReview([a, c], "PH-100", "en").h.change).toBeNull()
})
it("uses the term sheet for structured limits and excesses in either language", () => {
    const docs = [term(2025, 575), term(2026, 632.5)].map((doc, i) => {
        const data = doc.extractionCache.extraction.acordData
        return {
            ...doc,
            extractionCache: {
                extraction: {
                    acordData: {
                        ...data,
                        coverages: [
                            {
                                name: "Flood",
                                status: "included",
                                limits: [{ amount: i ? 800 : 700, basis: "per_event" }],
                                deductibles: [{ amount: i ? 80 : 70, basis: "per_claim" }],
                            },
                        ],
                    },
                },
            },
        }
    })
    for (const lang of ["el", "en"] as const) {
        const report = renewalReview(docs, "PH-100", lang).changes.join(" ")
        expect(report).toMatch(/Flood.*700.*70.*800.*80/)
        expect(report).toContain(lang === "el" ? "Απαλλαγή" : "Deductible")
    }
})
it("reports exclusions and withholds an unverified quote", () => {
    const value = {
        coverages: [{ name: "Windscreen", status: "excluded" }],
        extraction: { sources: { "acordData.coverages.0": { page: 9, snippet: "hidden", verified: false } } },
    }
    expect(explore(value, "en", "glassCase").rows[0]).toMatchObject({ status: "out", source: null })
    expect(explore(value, "en", "waterCase").rows).toHaveLength(0)
})

it("blocks a changed insured list, supports aliases and leaves beneficiaries separate", () => {
    const a = term(2025, 575),
        b = term(2026, 632.5)
    const before = a.extractionCache.extraction.acordData,
        after = b.extractionCache.extraction.acordData
    Object.assign(before, { insureds: [{ name: "A" }, { name: "B" }], motor: { licensePlate: "AB-123" } })
    Object.assign(after, { insureds: [{ name: "B" }, { name: "A" }], beneficiaries: [{ name: "D" }] })
    Object.assign(after.vehicle, { registrationNumber: "AB123" })
    expect(renewalReview([a, b], "PH-100", "en").h.change?.amount).toBe(57.5)
    Object.assign(after, { insureds: [{ name: "C" }, { name: "A" }] })
    expect(renewalReview([a, b], "PH-100", "en").h.change).toBeNull()
})

it("preserves repeated terms and structured fees, and signs a decrease", () => {
    const pair = [term(2025, 575), term(2026, 517.5)]
    pair.forEach(
        (
            {
                extractionCache: {
                    extraction: { acordData: data },
                },
            },
            i,
        ) => {
            Object.assign(data, {
                perksAndBenefits: [
                    { name: "Care", usageLimit: i + 2 },
                    { name: "Care", usageLimit: 1 },
                ],
            })
            Object.assign(data.policy.premium, { tax: { amount: 50 + i, currency: "EUR" } })
        },
    )
    const review = renewalReview(pair, "PH-100", "en")
    expect(review.changes.join(" ")).toMatch(/Care.*2.*3.*Tax.*50.*51/)
    expect(review.summary).toContain("-10%")
})

it("never infers dependent travel or private hospital cover from a partial match", () => {
    for (const [name, k] of [
        ["Hospital care", "clinicCase"],
        ["Παιδιατρική φροντίδα", "childCase"],
        ["Travel abroad", "childCase"],
        ["Water damage", "waterCase"],
    ] as const) {
        expect(explore({ coverages: [{ name, status: "included" }] }, "en", k).rows[0]).toMatchObject({
            partial: true,
            status: "unknown",
        })
    }
})
