import { renderToStaticMarkup } from "react-dom/server"
import { render, fireEvent } from "@testing-library/react"
import { saveCalendar } from "@/lib/wallet/save-calendar"
import { trialReviewFile } from "@/lib/wallet/review-tools"
import { describe, expect, it, vi } from "vitest"
import { TrialNotice } from "@/components/monetization/TrialNotice"

const endsAt = "2027-01-03T22:30:00.000Z"
const notice = (language: "el" | "en", renewing: boolean) => renderToStaticMarkup(
    <TrialNotice language={language} showManage rate={{ amountEur: 79, period: "annual", trial: { endsAt, renewing } }} />
)

describe("confirmed trial details", () => {
    it("uses Athens time even across midnight and links directly to the renewal control", () => {
        const html = notice("en", true)
        expect(html).toContain("04 January 2027")
        expect(html).toContain("00:30")
        expect(html).toContain("€79 a year")
        expect(html).toContain("/account/plan#renewal")
        expect(notice("el", true)).toContain("τον χρόνο")
    })
    it("confirms cancellation without suggesting that a charge is still due", () => {
        expect(notice("en", false)).toContain("Renewal is off")
        expect(notice("el", false)).toContain("χωρίς χρέωση")
        expect(notice("en", false)).not.toMatch(/€79|#renewal/)
    })
})

vi.mock("@/lib/wallet/save-calendar", () => ({ saveCalendar: vi.fn() }))

it("downloads a private reminder 48 hours before conversion and hides it on cancellation", () => {
    const trial = { endsAt: new Date(Date.now() + 72 * 3600000).toISOString(), renewing: true }
    const rate = { amountEur: 79, period: "annual", trial } as const
    const view = render(<TrialNotice rate={rate} language="en" />)
    fireEvent.click(view.getByRole("button", { name: /calendar reminder/ }))
    const [file] = vi.mocked(saveCalendar).mock.calls[0]
    expect(file).toContain("CLASS:PRIVATE")
    expect(file).toContain("URL:https://www.policywallet.gr/account/plan")
    expect(file).not.toMatch(/€|cus_|sub_|RRULE/)
    view.rerender(<TrialNotice rate={{ ...rate, trial: { ...trial, renewing: false } }} language="en" />)
    expect(view.queryByRole("button")).toBeNull()
})

it("preserves the UTC instant across clock changes and rejects reminders in the past", () => {
    const end = "2027-03-29T10:13:18Z"
    expect(trialReviewFile(end, "Review", "Check", new Date("2027-03-20"))).toContain("DTSTART:20270327T101318Z")
    expect(() => trialReviewFile(end, "Review", "Check", new Date("2027-03-28"))).toThrow(RangeError)
})
