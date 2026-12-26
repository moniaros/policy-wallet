import { describe, it, vi, expect, beforeEach } from "vitest"

const destination = vi.hoisted(() => vi.fn(async () => "https://billing.stripe.com/fixture"))
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUser: async () => ({ dbUser: { id: "agent-1", roles: "agent" }, supabaseUser: {} }),
}))
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url) } }))
vi.mock("next/headers", () => ({
    cookies: async () => ({ get: () => ({ value: "policyholder" }) }),
    headers: async () => new Headers({ host: "www.policywallet.gr" }),
}))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ success: true }) }))
vi.mock("@/lib/intelligence/billing", () => ({ billingDestination: destination }))
vi.mock("@/lib/intelligence/access", () => ({ hasPaidIntelligenceSeat: () => false }))

import { beginSubscription, manageSubscription } from "@/app/(protected)/market-desk/actions"

describe("Greece-only purchase declaration", () => {
    beforeEach(() => { destination.mockClear() })
    it.each(["", "FR", "GR,FR", "GR,GR"])("rejects absent, foreign or duplicate inputs %s", async value => {
        const form = new FormData()
        if (value) for (const country of value.split(",")) form.append("businessCountry", country)
        await expect(beginSubscription(form)).rejects.toThrow("billing=territory")
        expect(destination).not.toHaveBeenCalled()
    })
    it("permits Greek purchases and never requires the declaration to cancel", async () => {
        const form = new FormData()
        form.append("businessCountry", "GR")
        await expect(beginSubscription(form)).rejects.toThrow("billing.stripe.com")
        await expect(manageSubscription()).rejects.toThrow("billing.stripe.com")
        expect(destination).toHaveBeenNthCalledWith(1, {}, "agent-1", "checkout", "www.policywallet.gr", undefined)
        expect(destination).toHaveBeenNthCalledWith(2, {}, "agent-1", "manage", "www.policywallet.gr", undefined)
    })
})
