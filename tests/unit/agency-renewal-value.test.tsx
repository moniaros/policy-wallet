import { describe, it, expect } from "vitest"
import { fireEvent, render, cleanup } from "@testing-library/react"
import { breakEvenMinutes, retentionScenario, renewalWindow } from "@/lib/intelligence/renewal-value"
import { portfolioTotals } from "@/lib/intelligence/portfolio"
import { RenewalPlanner } from "@/components/intelligence/RenewalPlanner"

const policy = {
    ownerUserId: "private-a", status: "active", insurerName: "Allianz", premiumCurrency: "EUR",
    premiumAmount: 100.25, startDate: "2026-01-01", endDate: "2026-03-27", policyNumber: "A-12345",
}
const portfolio = () => portfolioTotals([
    policy, policy,
    { ...policy, ownerUserId: "private-b" },
    { ...policy, policyNumber: "B-23451", endDate: "2026-04-03", premiumAmount: 300, insurerName: "Generali" },
    { ...policy, policyNumber: "B-23452", endDate: "2026-04-04", premiumAmount: 200 },
    { ...policy, policyNumber: "B-23453", endDate: "2026-04-26", premiumCurrency: "USD" },
    { ...policy, policyNumber: "B-23454", endDate: "2026-04-27", premiumCurrency: null },
    { ...policy, policyNumber: "B-23455", endDate: "2026-06-25", premiumAmount: 0 },
    { ...policy, policyNumber: "B-23456", endDate: "2026-06-26" },
    { ...policy, policyNumber: "B-23457", endDate: "2026-03-26" },
    { ...policy, policyNumber: "B-23458", status: "cancelled" },
], new Date("2026-03-27T21:59:54Z"))

describe("Renewal planning", () => {
    it("includes Athens today and day N over DST, deduplicates per owner and excludes unpriced amounts", () => {
        const book = portfolio()
        expect(book.expiry.map(r => [r.days, r.count, r.priced, r.cents])).toEqual([
            [7, 3, 3, 50050], [15, 4, 4, 70050], [30, 5, 4, 70050], [60, 6, 4, 70050], [90, 7, 4, 70050],
        ])
        expect(book.expiring).toBe(5)
        expect(book.expiry[0].leading[0].cents).toBe(30000)
        expect(book.expiry[2].leading[0].cents).toBe(40050)
        expect(JSON.stringify(book)).not.toMatch(/private-|12345|B-234/)
    })
    it("never passes arbitrary windows to the renewal query", () => {
        expect(renewalWindow("30")).toBe(30)
        for (const value of ["", ["30"], "-1", "30x", "365", undefined]) expect(renewalWindow(value)).toBeUndefined()
    })
    it("reconciles baseline, downside, zero target and cents", () => {
        expect(retentionScenario(70050, "80", "90")).toEqual({ base: 56040, target: 63045, difference: 7005 })
        expect(retentionScenario(10000, "80,25", "0")?.difference).toBe(-8025)
        for (const invalid of ["", "100.01", "-1", "9e1", "1.000"]) expect(retentionScenario(10000, invalid, "0")).toBeNull()
        expect(retentionScenario(0, "20", "40")).toBeNull()
    })
    it("derives the minute threshold from the subscription price without accepting grouping or infinity", () => {
        expect(breakEvenMinutes("35,00")).toBe(84)
        expect(breakEvenMinutes("55")).toBe(54)
        for (const v of ["", "0", "Infinity", "1,000", "-35", "1e2"]) expect(breakEvenMinutes(v)).toBeNull()
    })
    it.each(["el", "en"] as const)("updates value and handoff without putting private inputs into the URL in %s", language => {
        const r = render(<RenewalPlanner language={language} expiry={portfolio().expiry} />)
        try {
            const [a,b] = r.getAllByRole("textbox")
            fireEvent.change(a, {target: {value:"80"}})
            fireEvent.change(b, {target: {value:"90"}})
            expect(r.container.textContent).toMatch(/70[.,]05/)
            fireEvent.change(r.getByRole("combobox"), {target: {value:"7"}})
            expect(r.container.textContent).toMatch(/50[.,]05/)
            expect(r.getByRole("link").getAttribute("href")).toBe("/renewals?days=7")
            expect(r.container.querySelector("[data-sentry-block]")).toBeTruthy()
        } finally { cleanup() }
    })
})
