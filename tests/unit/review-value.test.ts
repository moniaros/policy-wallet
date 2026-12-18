import { expect, it } from "vitest"
import { comparisonPeriods, periodLedger } from "@/lib/review/value"
import { receiptKey, receiptsFor, sameVisit } from "@/lib/review/receipts"
import { signals } from "@/lib/review/signals"
import type { Overview } from "@/lib/review/service"

it("uses complete adjacent calendar periods over a year boundary", () => {
    expect(comparisonPeriods("2026-01-14", "month")).toEqual(["2026-01", "2025-12"])
    expect(comparisonPeriods("2026-01-14", "last")).toEqual(["2025", "2024"])
})
it("counts each saving once and excludes withdrawn usage", () => {
    const v = {
        today: "2026-01-14",
        active: [{ id: "p" }],
        benefits: [],
        records: [
            {
                details: {
                    kind: "renewal",
                    date: "2026-01-01",
                    currency: "EUR",
                    outcome: "negotiated",
                    offer: 63250,
                    accepted: 57500,
                    cents: 100,
                },
            },
            {
                policyId: "p",
                details: { kind: "receipt", item: "gone", date: "2026-01-01", currency: "EUR", cents: 1000 },
            },
            { details: { kind: "paid", date: "2025-12-01", currency: "USD", cents: 50000 } },
        ],
    } as unknown as Overview
    const invoices = [{ date: "2025-12-14", currency: "EUR", cents: 3900 }]
    expect(periodLedger(v, invoices, "2026-01")).toEqual({
        confirmed: [{ currency: "EUR", cents: 5750 }],
        paid: [],
        reported: [],
        usedValue: [],
        subscription: [],
    })
    expect(periodLedger(v, invoices, "2025-12")).toMatchObject({
        subscription: invoices,
        paid: [{ currency: "USD", cents: 50000 }],
    })
})

it("attributes each visit to its month, but signals the benefit once and honours a withdrawn use", () => {
    const d = {
        kind: "receipt" as const,
        item: "d",
        source: "s",
        period: "term",
        date: "2026-01-05",
        member: "Alex",
        provider: "Clinic Two",
        units: 1,
        currency: "EUR",
        cents: 3550,
        note: "",
    }
    const key = receiptKey(d)
    const b = {
        item: { id: "d", policyId: "p", sourceVersion: "s", logPeriod: { key: "term" } },
        policy: { label: "Example" },
        status: "used",
        usedOn: d.date,
        stale: false,
    }
    const v = {
        today: "2026-02-11",
        active: [],
        plan: [],
        permission: { paid: true },
        benefits: [b],
        records: [
            { policyId: "p", key, details: d },
            { policyId: "p", key: key + "|two", details: { ...d, date: "2026-02-01" } },
            { policyId: "p", key: key + "|three", details: { ...d, date: "2026-02-03", cents: 2000 } },
        ],
    } as unknown as Overview
    expect(sameVisit(d, { ...d, member: " alex ", provider: "CLINIC  two" })).toBe(true)
    expect(sameVisit(d, { ...d, member: "Sam" })).toBe(false)
    expect(receiptsFor(v, v.benefits[0]).every((r) => r.current)).toBe(true)
    expect(periodLedger(v, [], "2026-01").usedValue.map((r) => r.cents)).toEqual([3550])
    expect(periodLedger(v, [], "2026-02").usedValue.map((r) => r.cents)).toEqual([3550, 2000])
    expect(signals(v)).toMatchObject([
        { key: "used", date: "2026-02-03", href: "/review?view=benefits#use-d" },
    ])
    b.usedOn = "2026-01-02"
    expect(periodLedger(v, [], "2026-01").usedValue).toEqual([])
    b.stale = true
    expect(periodLedger(v, [], "2026").usedValue).toEqual([])
    b.stale = false
    b.status = "unused"
    expect(periodLedger(v, [], "2026").usedValue).toEqual([])
    expect(signals(v)).toEqual([])
})

it("uses the checkup completion day only when no service date was supplied", () => {
    const v = {
        today: "2026-02-11",
        active: [],
        plan: [],
        permission: { paid: true },
        records: [],
        benefits: [
            { item: { id: "c" }, policy: { label: "Example" }, status: "used", completedOn: "2026-02-08" },
        ],
    } as unknown as Overview
    expect(signals(v)).toMatchObject([{ key: "used", date: "2026-02-08" }])
    v.benefits[0].usedOn = "2026-01-03"
    expect(signals(v)).toEqual([])
})

it("keeps historical use tied to its period even after rollover or expiry", () => {
    const d = {
        kind: "receipt",
        item: "d",
        period: "old",
        source: "s1",
        date: "2025-12-01",
        cents: 1200,
        currency: "EUR",
    }
    const use = { itemKey: "d", periodKey: "old", sourceVersion: "s1", status: "used", usedOn: d.date }
    const uses = [use]
    const v = {
        today: "2026-02-11",
        active: [],
        uses,
        benefits: [{ item: { id: "d", policyId: "p", sourceVersion: "s2", period: { key: "new" } } }],
        records: [{ policyId: "p", key: receiptKey(d), details: d }],
    } as unknown as Overview
    let checkups: { policyKey: string; year: number }[] = []
    const values = () => periodLedger(v, [], "2025", checkups).usedValue
    expect(values()).toEqual([{ cents: 1200, currency: "EUR" }])
    use.status = "not_used"
    expect(values()).toEqual([])
    use.status = "used"
    v.benefits = []
    expect(values()).toHaveLength(1)
    uses.length = 0
    expect(values()).toEqual([])
    d.period = "2025"
    checkups = [{ policyKey: "other", year: 2025 }]
    expect(values()).toEqual([])
    checkups = [{ policyKey: "p", year: 2025 }]
    expect(values()).toHaveLength(1)
})
