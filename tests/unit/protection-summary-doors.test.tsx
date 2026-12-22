import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"
import { ProtectionSummary, type ProtectionSummaryCopy } from "@/components/protection/ProtectionSummary"
import type { CoverageStatusSummary } from "@/lib/protection/coverage-status"

const words = { appears_covered: "a", finding: "b", no_policy: "c", not_checked: "d" }
const copy: ProtectionSummaryCopy = {
    title: "T",
    denominatorExpected: "Από τις {n} κατηγορίες που σας αφορούν",
    denominatorHeldOnly: "Από τις {n} κατηγορίες",
    underReviewOnly: "{n} υπό εξέταση",
    underReviewOnlyOne: "1 υπό εξέταση",
    notRecorded: "{n} δεν καταγράφονται",
    notRecordedOne: "1 δεν καταγράφεται",
    heldElsewhere: "{list}",
    meaning: words,
    status: words,
}
const summary: CoverageStatusSummary = {
    appearsCovered: 1, finding: 1, noPolicy: 1, notChecked: 1, underReviewOnly: 1, relevantCount: 5, notRecorded: 0, heldElsewhere: 0, hasExpectedLines: true,
} as CoverageStatusSummary

/**
 * The category list exists only on /protection's default lens. A bare
 * `#categories` did nothing on /protection?lens=risk, so every door to the list
 * names the page as well.
 */
describe("the summary's doors to the category list", () => {
    const mount = () => render(<ProtectionSummary summary={summary} heldElsewhereLabels={[]} copy={copy} />).container

    it("work from either lens", () => {
        const doors = [...mount().querySelectorAll("a")].map((a) => a.getAttribute("href")!).filter((href) => href.includes("#categories"))
        expect(doors.length).toBe(6)
        for (const href of doors) expect(new URL(href, "http://x").pathname + new URL(href, "http://x").hash).toBe("/protection#categories")
        for (const href of doors) expect(new URL(href, "http://x").searchParams.has("lens")).toBe(false)
    })

    it("the denominator is one flowing sentence, not a flex row of three columns", () => {
        const link = mount().querySelector('[data-count="branch.relevantCount"]')!
        expect(link.textContent).toBe("Από τις 5 κατηγορίες που σας αφορούν")
        expect(link.className).not.toMatch(/\bflex\b|inline-flex/)
    })
})
