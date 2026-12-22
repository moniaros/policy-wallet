// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const fixture = vi.hoisted(() => ({
    roles: "policyholder",
    active: "agent",
    grants: vi.fn(),
    policies: vi.fn(),
}))

vi.unmock("next/navigation")
vi.mock("server-only", () => ({}))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: fixture.active }) }) }))
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUser: async () => ({ dbUser: { id: "agent-1", roles: fixture.roles, preferredLanguage: "en" } }),
}))
vi.mock("@/lib/db", () => ({
    db: { policy: { findMany: fixture.policies }, accessGrant: { findMany: fixture.grants } },
}))

import MarketDeskPage from "@/app/(protected)/market-desk/page"

async function renderReport() {
    return renderToStaticMarkup(await MarketDeskPage({ searchParams: Promise.resolve({}) }))
}

describe("Market Desk role and policy visibility", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        fixture.roles = "agent"
        fixture.active = "agent"
        fixture.grants.mockResolvedValue([{ scope: "policy:shared-test" }])
        fixture.policies.mockResolvedValue([])
    })

    it.each([
        ["policyholder", "agent"],
        ["policyholder, agent", "policyholder"],
        ["admin", "agent"],
        ["admin", "admin"],
        ["policyholder", "policyholder"],
    ])("does not read an agency book as %s with %s selected", async (roles, active) => {
        fixture.roles = roles
        fixture.active = active
        await expect(renderReport()).rejects.toMatchObject({ digest: expect.stringContaining(";/dashboard;") })
        expect(fixture.grants).not.toHaveBeenCalled()
        expect(fixture.policies).not.toHaveBeenCalled()
    })

    it("opens the desk for a dual-role user only after switching to the agent role", async () => {
        fixture.roles = "policyholder, agent"
        const html = await renderReport()
        expect(html).toContain("Insurance Intelligence")
        expect(html).toContain('id="benchmark"')
        expect(html).toContain('id="rankings"')
    })

    it("scopes the query to a live relationship and an upload or active grant, and strips owner and policy IDs", async () => {
        fixture.policies.mockResolvedValue([
            {
                ownerUserId: "private-owner",
                policyNumber: "private-reference",
                insurerName: "Allianz",
                startDate: "2022-01-01",
                endDate: "2099-12-31",
                status: "active",
                premiumAmount: 157,
                premiumCurrency: "EUR",
            },
        ])
        const html = await renderReport()
        expect(fixture.grants).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    granteeUserId: "agent-1",
                    status: "active",
                    scope: { startsWith: "policy:" },
                }),
            }),
        )
        expect(fixture.policies.mock.calls[0][0].where).toMatchObject({
            OR: [{ createdByUserId: "agent-1" }, { id: { in: ["shared-test"] } }],
            owner: {
                customerRelationshipsAsCustomer: {
                    some: { agentUserId: "agent-1", status: { notIn: ["inactive", "terminated"] } },
                },
            },
        })
        expect(html).toContain("Your in-force book today")
        expect(html).toContain("€157")
        expect(html).not.toMatch(/private-owner|private-reference|shared-test/)
    })

    it("keeps public figures and shows an explicit disclosure on a failed private query", async () => {
        fixture.policies.mockRejectedValueOnce(new Error("private-test-error"))
        const html = await renderReport()
        expect(html).toContain("Portfolio data is temporarily unavailable.")
        expect(html).not.toContain("private-test-error")
        expect(html).toContain("Annual estimate")
    })
})
