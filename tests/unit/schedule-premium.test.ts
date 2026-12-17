// @vitest-environment node
import { describe, expect, it } from "vitest"
import { scheduleDraft } from "@/lib/wallet/schedule-draft"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { reconcileSchedulePremium } from "@/lib/services/ai/schedule-premium"
import { enrichExtractionPayload } from "@/lib/services/ai/extraction-enrichment"

const policy = {
    policyNumber: "12345678", documentKind: "policy_schedule", premiumCurrency: "EUR",
    startDate: "2026-02-01", endDate: "2027-01-31",
}
const header = "Συμβόλαιο 12345678 - Ανανεωτήριο 9999999 Έναρξη : 01.02.2026 (ώρα 12:00) Λήξη : 31.01.2027"
const pages = (...parts: string[]) => ({ pages: [header, ...parts], sampledPages: parts.length + 1, pageCount: parts.length + 1 })
const amount = "ΟΛΙΚΑ ΑΣΦΑΛΙΣΤΡΑ 1.234,56 €"

describe("schedule premium reconciliation", () => {
    it("recovers a missing total and retains a verifiable citation and review flag", () => {
        const local = pages("Καθαρά ασφάλιστρα 970,00 " + amount)
        const result = reconcileSchedulePremium(policy, local)
        expect(result).toMatchObject({ premiumAmount: 1234.56, extractionConfidence: { requiresReview: true } })
        const enriched = enrichExtractionPayload(result, undefined, "gemini", local)
        expect(enriched.acordData.extraction.sources.premiumAmount).toMatchObject({ page: 2, verified: true })
        expect(enriched.acordData.policy.premium.amount).toBe(1234.56)
    })
    it("reads the currency of the same Greek premium table even with a mixed alphabet", () => {
        const result = reconcileSchedulePremium({ ...policy, premiumCurrency: undefined },
            pages("ΝΟΜΙΣΜΑ : (ΕUR) Καθαρά Ασφάλιστρα 100,00 Φόρος 15,00 ΟΛΙΚΑ ΑΣΦΑΛΙΣΤΡΑ 115,00"))
        expect(result).toMatchObject({ premiumAmount: 115, premiumCurrency: "EUR" })
    })
    it("preserves the printed currency and Greek PDF phi glyph", () => {
        const result = reconcileSchedulePremium({ ...policy, premiumCurrency: undefined }, pages("Ολικά Ασϕάλιστρα/ Overall Premium 45,67 USD"))
        expect(result).toMatchObject({ premiumAmount: 45.67, premiumCurrency: "USD" })
    })
    it("flags disagreements without silently replacing the model's answer", () => {
        const result = reconcileSchedulePremium({ ...policy, premiumAmount: 950 }, pages(amount))
        expect(result).toMatchObject({ premiumAmount: 950, extractionConfidence: { requiresReview: true } })
    })
    it("requires one total, a matching policy, term and a schedule", () => {
        for (const input of [{ ...policy, policyNumber: "9999999" }, { ...policy, startDate: "2025-02-01" },
            { ...policy, documentKind: "renewal_notice" }]) {
            expect(reconcileSchedulePremium(input, pages(amount))).toBe(input)
        }
        for (const local of [pages(amount, amount), pages("Ολικά ασφάλιστρα 120,00"),
            pages(amount, "Έναρξη 01.02.2027 Λήξη 31.01.2028"), pages("Καθαρά ασφάλιστρα 123,45"),
            pages("Ολικά ασφάλιστρα 123,456"), pages("Ολικά ασφάλιστρα δόσης 1,00"),
            pages(amount, "Συμβόλαιο 23456789")]) {
            expect(reconcileSchedulePremium(policy, local)).toBe(policy)
        }
    })
})

describe("health schedule net installment", () => {
    const local = pages("Συνολικό ασφάλιστρο δόσης: 95,20 € Το παραπάνω καθαρό ασφάλιστρο επιβαρύνεται με το φόρο ασφαλίστρων")
    it("withholds the net amount from both wallet and nested policy fields", () => {
        const input = {
            ...policy, premiumAmount: 95.2, acordData: { policy: { premium: { amount: 95.2, currency: "EUR" } } },
            extractionConfidence: { overall: 95, requiresReview: false, fields: { premiumAmount: 95 } },
            extractionSources: { premiumAmount: { page: 2, snippet: "95,20 €" } },
        }
        const result = reconcileSchedulePremium(input, local)
        expect(result.premiumAmount).toBeUndefined()
        const enriched = enrichExtractionPayload(result, undefined, "gemini", local)
        expect(enriched.acordData.policy.premium.amount).toBeNull()
        expect(enriched.acordData.extraction.requiresReview).toBe(true)
        expect(enriched.acordData.extraction.missingCriticalFields).toContain("premiumAmount")
        expect(enriched.acordData.extraction.sources.premiumAmount).toBeUndefined()
        expect(input.acordData.policy.premium.amount).toBe(95.2)
    })
    it("leaves a separately extracted gross amount intact", () => {
        const input = { ...policy, premiumAmount: 109.48 }
        expect(reconcileSchedulePremium(input, local)).toBe(input)
    })
})

describe("draft after an empty reading", () => {
    const schedule = "Αριθμός ασφαλιστηρίου: 12345678 Περίοδος ασφάλισης: 01.05.2026 - 30.04.2027 " + amount
    const text = { pages: [schedule], pageCount: 1, sampledPages: 1 }
    it("recovers labelled values for the edit form only", () => {
        expect(scheduleDraft(text)).toEqual({
            policyNumber: "12345678", startDate: new Date("2026-05-01"), endDate: new Date("2027-04-30"),
            premiumAmount: 1234.56, premiumCurrency: "EUR",
        })
        expect(scheduleDraft({ ...text, pages: [schedule + " " + schedule] })).toBeNull()
        expect(scheduleDraft({ ...text, pages: [schedule.replace("30.04", "31.04")] })).toBeNull()
        expect(scheduleDraft({ ...text, requiresVision: true })).toBeNull()
    })
    it("does not turn upload placeholder dates into a renewal", () => {
        const failed = { status: "action_needed", endDate: "2027-12-17", acordData: { processingError: { code: "EXTRACTION_EMPTY" } } }
        expect(resolvePolicyLifecycle(failed)).toEqual({ status: "action_needed", daysUntilExpiry: null, endDate: null })
    })
})
