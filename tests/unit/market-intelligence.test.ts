import { describe, expect, it } from "vitest"
import { classes, createMarket, growth, sum } from "@/lib/intelligence/market"
import edition from "@/lib/intelligence/edition.json"
import { portfolioTotals } from "@/lib/intelligence/portfolio"

const { compareBook, exportRows, measures, marketFormat, readWatchlist, watchlistLink } = createMarket(edition)

describe("PolicyWallet Intelligence public series", () => {
    it("reconciles all classes to the published totals for each matching period", () => {
        expect(classes).toHaveLength(25)
        for (let i = 1; i <= edition.through; i++) {
            const data = classes.map((key) => measures(key, i))
            const total = measures("total", i)
            for (const metric of ["before", "actual", "base"] as const) {
                expect(sum(data.map((row) => row[metric]))).toBeCloseTo(total[metric], 2)
                expect(measures("life", i)[metric] + measures("nonlife", i)[metric]).toBeCloseTo(total[metric], 2)
            }
        }
        expect(measures("total").actual).toBeCloseTo(4854862016.927, 2)
        expect(measures("total").growth).toBeCloseTo(9.893, 3)
    })
    it("preserves small nonzero values and distinguishes true zero in both languages", () => {
        const small = edition.ranks.T4.rows[9].share * 100
        const share = marketFormat("en").share
        expect(share(small)).toBe("0.001%")
        expect(marketFormat("el").share(small)).toBe("0,001%")
        expect(share((100 * measures("5").actual) / measures("total").actual)).toBe("0.0002%")
        expect(share(0)).toEqual("0.00%")
        expect(share(0.0000005)).toEqual("<0.00001%")
        expect(marketFormat("en").pct(null)).toBe("—")
    })
    it("exports the matched months only, with full-precision growth calculated before rounding", () => {
        const csv = exportRows("10", 3, "T1", 0, "en")
        const march = edition.lines["10"].current[2]
        expect(csv).toContain('"Mar","' + edition.lines["10"].prior[2].toFixed(2) + '","' + march.toFixed(2) + '"')
        expect(csv).not.toContain('"Apr",')
        expect(csv).toContain(measures("10", 3).delta.toFixed(2))
    })
    it("holds the reported months constant when changing the last quarter", () => {
        const base = measures("total")
        const early = measures("total", 3, 5)
        expect(early.reported).toBe(base.actual)
        expect(early.actual).toBeLessThan(early.reported)
        expect(early.base).toBeCloseTo(6543389321.91, 2)
        expect(early.scenario).toBeCloseTo(6627815687.16, 2)
        expect(() => measures("life", 10)).toThrow()
        expect(() => measures("life", 9, -26)).toThrow()
    })
    it("compares written premiums over equal months without inventing missing growth", () => {
        const result = compareBook("total", 9, 100000, 120000)!
        expect(result.own).toBeCloseTo(20)
        expect(result.gap).toBeCloseTo(10.107, 3)
        expect(result.target).toBeCloseTo(109892.97, 2)
        expect(growth(50, null)).toBeNull()
        for (const n of [0, -5, Infinity, NaN]) expect(compareBook("total", 3, n, 100)).toBeNull()
        expect(compareBook("total", 3, 100, 0)?.own).toBe(-100)
    })
    it("uses only published names in bookmarks and exports the selected ranking with its own source", () => {
        const rows = edition.ranks.T1.rows
        const names = [rows[1].name, rows[2].name]
        const url = new URL(watchlistLink("T1", [...names, "private"]), "https://example.org")
        expect(url.search).not.toContain("private")
        expect(readWatchlist("T1", url.searchParams.get("watch")!).picked).toEqual(names)
        expect(readWatchlist("__proto__", "private").picked).toEqual([])
        const csv = exportRows("10", 6, "T1", 0.5, "en", names)
        expect(csv).toContain(edition.ranks.T1.url)
        expect(csv).toContain(edition.csv)
        expect(csv).toContain("PolicyWallet model")
        expect(csv).toContain("0.5%")
        expect(csv).not.toContain(rows[0].name)
        for (const name of names) expect(csv).toContain(name)
        expect(exportRows("I", 9, "T4", 0, "en")).toMatch(/Cyprialife Hellas","10","","10421.00",""/)
    })
})

describe("Agent portfolio aggregates", () => {
    it("deduplicates within owners and leaves expired cover and other currencies out of euro totals", () => {
        const policy = {
            ownerUserId: "owner-a",
            policyNumber: "A-12345",
            status: "active",
            insurerName: "Allianz",
            premiumCurrency: "EUR",
            premiumAmount: 100,
            startDate: "2026-01-01",
            endDate: "2026-12-31",
        }
        const result = portfolioTotals(
            [
                policy,
                policy,
                { ...policy, ownerUserId: "owner-b" },
                { ...policy, policyNumber: "B-54321", insurerName: "Generali", premiumAmount: 300 },
                { ...policy, policyNumber: "C-11111", premiumCurrency: "USD" },
                { ...policy, policyNumber: "A-44444", endDate: "2026-11-18" },
            ],
            new Date("2026-12-15T00:00:00Z"),
        )
        expect(result).toMatchObject({ policyCount: 4, expiring: 4, measured: 3, premiums: 500, concentration: 60 })
        expect(JSON.stringify(result)).not.toMatch(/owner-|12345|54321/)
    })
})
