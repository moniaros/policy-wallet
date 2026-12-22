import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { render } from "@testing-library/react"
import { isShownInGreek, ShownInGreekNote } from "@/components/ui/ShownInGreekNote"

const GREEK = "Το ασφαλιστήριο δεν αναφέρει κάλυψη θραύσης κρυστάλλων για το όχημα."
const ENGLISH = "The policy issued by Εθνική Ασφαλιστική does not mention glass breakage cover."

describe("Greek analysis text on an English page says so", () => {
    it("is decided by the text, not by the field it came from", () => {
        expect(isShownInGreek("en", GREEK)).toBe(true)
        expect(isShownInGreek("en", ENGLISH, GREEK)).toBe(true)
        expect(isShownInGreek("en", ENGLISH)).toBe(false)
        expect(isShownInGreek("en", null, undefined, "")).toBe(false)
    })

    it("never shows to a Greek reader", () => {
        expect(isShownInGreek("el", GREEK)).toBe(false)
    })

    it("renders the wording the analysis page already uses", () => {
        expect(render(<ShownInGreekNote language="en" />).container.textContent).toBe("Shown in Greek")
    })

    it("is wired into every surface that prints a stored recommendation or finding meaning", () => {
        for (const file of ["components/coverage/RecommendationCards.tsx", "components/dashboard/home/AttentionList.tsx", "components/protection/GapList.tsx"]) {
            expect(readFileSync(file, "utf8"), file).toContain("<ShownInGreekNote")
        }
    })
})
