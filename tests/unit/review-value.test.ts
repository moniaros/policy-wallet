import { expect, it } from "vitest"
import { comparisonPeriods, periodLedger } from "@/lib/review/value"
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
