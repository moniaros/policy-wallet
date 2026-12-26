import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ auth: vi.fn(), profile: vi.fn(), policies: vi.fn(), create: vi.fn(), workspace: vi.fn() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: m.auth }))
vi.mock("@/lib/db", () => ({ db: { policyholderProfile: { findUnique: m.profile }, policy: { count: m.policies }, reviewEntry: { createMany: m.create } } }))
vi.mock("@/lib/risk/workspace", () => ({ loadRiskWorkspace: m.workspace }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { claimLossFigures } from "@/app/(protected)/protection/claim-loss-figures"

const figures = { income: null, savings: 4_000, mortgage: null, loans: null, inputs: { car: { amount: 8_000 } } }

describe("moving the public loss test into an account", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        m.auth.mockResolvedValue({ dbUser: { id: "u1", roles: "policyholder", preferredLanguage: "el" } })
        m.profile.mockResolvedValue({ preferences: { onboardingCompleted: true } })
        m.policies.mockResolvedValue(0)
        m.workspace.mockResolvedValue({ household: { income: 21_000, savings: 1, mortgage: null, loans: 500 } })
        m.create.mockResolvedValue({ count: 1 })
    })

    it("writes nothing without a sign-in, or for an advisor", async () => {
        m.auth.mockResolvedValueOnce(null)
        expect(await claimLossFigures(figures)).toEqual({ success: false })
        m.auth.mockResolvedValueOnce({ dbUser: { id: "a1", roles: "agent", preferredLanguage: "el" } })
        expect(await claimLossFigures(figures)).toEqual({ success: false })
        expect(m.create).not.toHaveBeenCalled()
    })
    it("waits until the first questions are answered or skipped", async () => {
        m.profile.mockResolvedValueOnce(null)
        expect(await claimLossFigures(figures)).toEqual({ success: false })
        expect(m.create).not.toHaveBeenCalled()
    })
    it("fills blanks from the profile, and never overwrites saved amounts", async () => {
        expect(await claimLossFigures(figures)).toEqual({ success: true, kept: true })
        const { data, skipDuplicates } = m.create.mock.calls[0][0]
        expect(skipDuplicates).toBe(true)
        expect(data[0]).toMatchObject({ userId: "u1", key: "figures", details: { income: 21_000, savings: 4_000, mortgage: null, loans: 500 } })
        m.create.mockResolvedValueOnce({ count: 0 })
        expect(await claimLossFigures(figures)).toEqual({ success: true, kept: false })
    })
    it("drops a shape it does not accept instead of retrying for ever", async () => {
        expect(await claimLossFigures({ ...figures, savings: -5 })).toEqual({ success: true, kept: false })
        expect(m.create).not.toHaveBeenCalled()
    })
})
