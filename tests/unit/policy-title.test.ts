import { describe, expect, it } from "vitest"
import { policyTitle, policyTitleLine, policyTitleLines } from "@/lib/wallet/policy-title"
import { claimDeadlineLine, claimDeadlines } from "@/lib/wallet/claim-deadlines"

const car = {
    id: "car",
    insurerName: "Interamerican",
    policyNumber: "MOT-1",
    lineOfBusiness: "motor",
    acordData: { vehicle: { make: "Toyota", model: "Yaris", plateNumber: "ΙΚΖ-4821" } },
}
const health = { id: "h1", insurerName: "Εθνική Ασφαλιστική", policyNumber: "HL-1", lineOfBusiness: "health", acordData: {} }

describe("a policy is named by what it protects", () => {
    it("car: make, model and plate, with the insurer on the second line", () => {
        expect(policyTitle(car, "el")).toMatchObject({ title: "Toyota Yaris", mark: "ΙΚΖ-4821" })
        expect(policyTitle(car, "el").detail).toContain("Interamerican")
        expect(policyTitleLine(car, "el")).toBe("Toyota Yaris · ΙΚΖ-4821")
    })

    it("the owner's own name for it wins", () => {
        expect(policyTitle({ ...car, nickname: "Το αμάξι της Άννας" }, "el").title).toBe("Το αμάξι της Άννας")
    })

    it("falls back to the type of cover, never to a placeholder", () => {
        expect(policyTitleLine(health, "el")).toMatch(/· Εθνική Ασφαλιστική$/)
        const pending = { ...health, insurerName: "__PENDING_EXTRACTION__", policyNumber: "PENDING-1", nickname: "Unknown Insurer" }
        const line = policyTitleLine(pending, "el")
        expect(line).not.toMatch(/PENDING|Unknown/)
        expect(line.length).toBeGreaterThan(2)
    })

    it("keeps the insured person's name out: these titles reach calendars and the phone's saved copy", () => {
        const named = { ...health, acordData: { insured: { name: "Μαρία Παπαδοπούλου" }, policyholder: { name: "Μαρία Παπαδοπούλου" } } }
        expect(policyTitleLine(named, "el")).not.toContain("Μαρία")
    })

    it("tells two alike apart by number, and only those", () => {
        const names = policyTitleLines([car, health, { ...health, id: "h2", policyNumber: "HL-2" }], "el")
        expect(names.get("car")).toBe("Toyota Yaris · ΙΚΖ-4821")
        expect(names.get("h1")).toMatch(/\(HL-1\)$/)
        expect(names.get("h2")).toMatch(/\(HL-2\)$/)
    })
})

describe("a reporting deadline is said once", () => {
    const stating = (summary: string, deadline: string | null) => ({
        notableConditions: [{ conditionType: "claim_deadline", summary: { el: summary, en: "Claims must be declared within 8 working days." }, deadline }],
    })

    it("adds the limit when the sentence lacks it, and does not repeat it", () => {
        expect(claimDeadlines(stating("Έγγραφη δήλωση ζημιάς", "8 εργάσιμες ημέρες"), "el")).toEqual([{ text: "Έγγραφη δήλωση ζημιάς", limit: "8 εργάσιμες ημέρες" }])
        expect(claimDeadlines(stating("Δήλωση ζημιάς εντός 8 εργάσιμων ημερών", "8 εργάσιμες ημέρες"), "el")[0].limit).toBeNull()
        expect(claimDeadlines(stating("Δήλωση ζημιάς εντός 48 ωρών", "8 ημέρες"), "el")[0].limit).toBe("8 ημέρες")
    })

    it("keeps two limits that share a sentence", () => {
        const two = { notableConditions: ["3 ημέρες", "8 ημέρες", "8 ημέρες"].map((deadline) => stating("Δήλωση ζημιάς", deadline).notableConditions[0]) }
        expect(claimDeadlines(two, "el").map((d) => d.limit).sort()).toEqual(["3 ημέρες", "8 ημέρες"])
    })

    it("does not show an English reader the Greek repeat", () => {
        expect(claimDeadlines(stating("Δήλωση ζημιάς", "8 εργάσιμες ημέρες"), "en")).toEqual([{ text: "Claims must be declared within 8 working days.", limit: null }])
    })

    it("fits on one line, and says nothing when the policy does", () => {
        expect(claimDeadlineLine({ text: "Έγγραφη δήλωση", limit: "8 ημέρες" })).toBe("8 ημέρες: Έγγραφη δήλωση")
        expect(claimDeadlineLine({ text: "Δήλωση άμεσα", limit: null })).toBe("Δήλωση άμεσα")
        expect(claimDeadlines({}, "el")).toEqual([])
    })
})
