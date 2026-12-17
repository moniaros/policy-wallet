import { expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"

it("explains a higher annual price in both locales and hides the notice at parity or below", () => {
    const notice = (annual: number, language: "el" | "en") =>
        renderToStaticMarkup(<AnnualCostNotice monthly={2.99} annual={annual} language={language} />)
    expect(notice(39, "el")).toContain("35,88")
    expect(notice(39, "en")).toContain("35.88")
    expect(notice(35.88, "en")).toBe("")
    expect(notice(29, "el")).toBe("")
})
