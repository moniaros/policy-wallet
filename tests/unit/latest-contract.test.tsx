/** Someone who has been a customer is not treated as a newcomer (lib/billing/latest-contract.ts). */
import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const findFirst = vi.hoisted(() => vi.fn())
vi.mock("@/lib/db", () => ({ db: { subscription: { findFirst } } }))

import { latestContract, type LatestContract } from "@/lib/billing/latest-contract"
import { PaymentFailedNotice } from "@/components/monetization/PaymentFailedNotice"

const row = (days: number, status = "expired") => ({
    planId: "ph-plus", status, plan: { displayName: "Plus" },
    currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
    currentPeriodEnd: new Date(Date.parse("2026-01-01T00:00:00Z") + days * 86_400_000),
})
const contract: LatestContract = { planId: "ph-plus", planName: "Plus", status: "past_due", billing: "monthly" }

beforeEach(() => findFirst.mockReset())

describe("latestContract", () => {
    it.each([[30, "monthly"], [365, "annual"]])("reads %i days as %s billing", async (days, billing) => {
        findFirst.mockResolvedValue(row(days))
        expect(await latestContract("u1", "policyholder")).toMatchObject({ planId: "ph-plus", planName: "Plus", billing })
    })

    it("counts only plans bought here, on the side that asks", async () => {
        findFirst.mockResolvedValue(null)
        expect(await latestContract("u1", "agent")).toBeNull()
        expect(findFirst.mock.calls[0][0].where).toEqual({
            userId: "u1", provider: "stripe", stripeSubscriptionId: { not: null }, plan: { planType: "agent" },
        })
    })
})

describe("PaymentFailedNotice", () => {
    it("names the paused plan and leads to the card", () => {
        render(<PaymentFailedNotice contract={contract} language="el" />)
        expect(screen.getByRole("alert").textContent).toContain("Plus")
        expect(screen.getByRole("link", { name: "Ενημέρωση κάρτας" })).toHaveAttribute("href", "/account/plan")
    })

    it.each([null, { ...contract, status: "expired" }, { ...contract, status: "active" }])("says nothing for %o", (value) => {
        const { container } = render(<PaymentFailedNotice contract={value} language="en" />)
        expect(container).toBeEmptyDOMElement()
    })
})
