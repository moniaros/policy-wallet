import { describe, expect, it } from "vitest"
import { quoteHref, quoteMessage } from "@/lib/intelligence/quotes"

describe("paid Intelligence enquiries", () => {
    it.each(["el", "en"] as const)("opens a localized request for each product in %s", (locale) => {
        const products = ["intelligence-agency", "intelligence-solo", "intelligence-report"] as const
        const messages = products.map((product) => {
            const url = new URL(quoteHref(locale, product), "https://example.test")
            expect(url.pathname).toBe(locale === "en" ? "/en/contact" : "/contact")
            const message = quoteMessage(locale, url.searchParams.get("interest"))
            expect(message).toContain("Insurance Intelligence")
            expect(message).toMatch(locale === "el" ? /προσφορά/ : /quote/)
            return message
        })
        expect(new Set(messages).size).toBe(products.length)
    })
    it("leaves unrelated contact forms alone", () => {
        for (const value of [undefined, "", ["intelligence-solo"], "constructor", "__proto__", "<b>note</b>"]) {
            expect(quoteMessage("el", value)).toBe("")
        }
    })
})
