import { describe, expect, it } from "vitest"
import { htmlToText } from "@/lib/email/email-service"
import { getBaseTemplate } from "@/lib/mail-templates"

describe("the plain-text part of an email", () => {
    const url = "https://www.policywallet.gr/auth/verify-email?token=a&lang=el"
    const text = htmlToText(getBaseTemplate({
        title: "Επιβεβαιώστε το email σας", description: "Πατήστε το κουμπί.", actionUrl: url, actionLabel: "Επιβεβαίωση", footerText: "Ευχαριστούμε",
    }))

    it("carries the words and the address, not the stylesheet", () => {
        expect(text).toContain("Επιβεβαιώστε το email σας")
        expect(text.split("\n")).toContain(url)
        expect(text).not.toMatch(/font-family|\{|<|&amp;/)
    })

    it("does not turn escaped text into more than it says", () => {
        expect(htmlToText("<p>&lt;b&gt; Α &amp;amp; Β</p><p>δύο<br>τρία</p>")).toBe("<b> Α &amp; Β\nδύο\nτρία")
    })

    it("prints a bare address once and drops mailto", () => {
        expect(htmlToText('<a href="mailto:info@example.gr">info@example.gr</a>')).toBe("info@example.gr")
    })
})
