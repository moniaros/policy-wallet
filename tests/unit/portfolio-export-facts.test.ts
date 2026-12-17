import { it, expect } from "vitest"
import { getTranslations } from "@/lib/i18n"
import { generatePortfolioReportHtml } from "@/lib/services/reports/portfolio-report"
import { premiumForPrompt } from "@/lib/wallet/policy-facts"

const row = { id: "1", status: "active", insurerName: "A & B", policyNumber: "123", lineOfBusiness: "motor",
    endDate: new Date("2026-03-01"), acordData: { renewalHistory: [{ endDate: "2027-03-01" }] },
    premiumAmount: 123.45, premiumCurrency: "GBP", nickname: "<test>" }
for (const language of ["el", "en"] as const) {
    it(`exports translated, escaped, current facts in ${language}`, () => {
        const html = generatePortfolioReportHtml([row, { ...row, premiumCurrency: "?" }, { ...row, premiumAmount: " " }],
            language, new Date("2026-07-01"), getTranslations(language).wallet.portfolioReport)
        expect(html).toContain(language === "el" ? "Ενεργό" : "Active")
        expect(html).toContain("2027")
        expect(html).toContain("&lt;test&gt;")
        expect(html).toContain("£")
        expect(html.match(/<td>—<\/td><\/tr>/g)).toHaveLength(2)
    })
}
it("keeps a denomination in AI context without inventing a euro price", () => {
    expect(premiumForPrompt(row)).toBe("123.45 GBP")
    expect(premiumForPrompt({ ...row, premiumCurrency: null })).toBe("unknown")
    expect(premiumForPrompt({ ...row, premiumAmount: null })).toBe("unknown")
})
