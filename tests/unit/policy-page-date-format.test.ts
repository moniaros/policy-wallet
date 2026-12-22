import { describe, expect, it } from "vitest"
import { formatDate, resolveLocale, type FormatLanguage } from "@/lib/i18n/format"
import { formatPolicyDate } from "@/lib/wallet/policy-detail"
import { formatDocumentDate } from "@/lib/dates/document-date"

/**
 * The policy page prints dates through three helpers. Two of them used el-GR's
 * default, so the same renewal read «3/9/2026» in the facts and «03/09/2026» in
 * the calendar block of one page.
 */
describe("the policy page writes a date one way", () => {
    it.each(["el", "en"] as FormatLanguage[])("all three helpers agree (%s)", (language) => {
        const locale = resolveLocale(language)
        expect(formatPolicyDate("2026-09-03", locale)).toBe(formatDate("2026-09-03", language))
        expect(formatDocumentDate("2026-09-03", locale)).toBe("03/09/2026")
        expect(formatDate("2026-09-03", language)).toBe("03/09/2026")
    })
})
