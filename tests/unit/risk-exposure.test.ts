import { describe, expect, it } from "vitest"
import { NO_AREA, areaId, areaName, byArea, byInsurer, callOrder, postcodeIn, totalsOf, underinsured, type InsuredBuilding } from "@/lib/risk/exposure"

const row = (over: Partial<InsuredBuilding>): InsuredBuilding => ({
    policyId: "p", clientId: "c", client: "Α", phone: null, email: null, title: "", insurer: "Ι", postcode: "15451", business: false, sum: 100, rebuild: null, cover: { earthquake: "yes", flood: "unstated", fire: "no" }, ...over,
})

describe("where a building is", () => {
    it("finds the postcode and not the street number or a phone", () => {
        expect(postcodeIn("Ερμού 12, 105 63 Αθήνα")).toBe("10563")
        expect(postcodeIn("Τσιμισκή 40, Θεσσαλονίκη, Τ.Κ. 54623")).toBe("54623")
        expect(postcodeIn("Κηφισίας 123, Μαρούσι")).toBeNull()
        expect(postcodeIn("Τηλ. 2101234567")).toBeNull()
        expect(postcodeIn("99999")).toBeNull()
        expect(postcodeIn(null)).toBeNull()
    })
    it("names the area in both languages", () => {
        expect(areaName(areaId("54623")!, "el")).toBe("Θεσσαλονίκη")
        expect(areaName(areaId("80100")!, "en")).toBe("Kythira")
        expect(areaName(areaId("15451")!, "en")).toBe("Attica")
    })
})

describe("the figures of a book", () => {
    const rows = [row({ policyId: "1" }), row({ policyId: "2", clientId: "d", client: "Β", sum: null, postcode: null, cover: { earthquake: "unstated", flood: "no", fire: "yes" } }), row({ policyId: "3", sum: 900, insurer: "Κ", cover: { earthquake: "no", flood: "yes", fire: "yes" } })]
    it("counts a missing sum and a missing postcode instead of dropping them", () => {
        expect(totalsOf(rows, "earthquake")).toEqual({ buildings: 3, clients: 2, sum: 1000, noSum: 1, state: { yes: 1, no: 1, unstated: 1 } })
        expect(byArea(rows, "earthquake").map((a) => [a.id, a.buildings])).toEqual([["10", 2], [NO_AREA, 1]])
    })
    it("puts those without cover first", () => expect(callOrder(rows, "earthquake").map((r) => r.policyId)).toEqual(["3", "2", "1"]))
    it("adds up what sits with one insurer", () => expect(byInsurer(rows)).toEqual([{ insurer: "Ι", buildings: 2, sum: 100 }, { insurer: "Κ", buildings: 1, sum: 900 }]))
    it("calls a building underinsured only when the document states both amounts", () => {
        expect(underinsured(row({ sum: 100, rebuild: 150 }))).toBe(true)
        expect(underinsured(row({ sum: 150, rebuild: 150 }))).toBe(false)
        expect(underinsured(row({ sum: null, rebuild: 150 }))).toBe(false)
        expect(underinsured(row({ sum: 100, rebuild: null }))).toBe(false)
    })
})
