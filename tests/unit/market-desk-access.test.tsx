// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const fixture = vi.hoisted(() => ({
    seat: undefined as unknown,
    roles: "policyholder",
    active: "agent",
    grants: vi.fn(),
    policies: vi.fn(),
}))

vi.unmock("next/navigation")
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: fixture.active }) }) }))
vi.mock("@/lib/auth-helpers", () => ({
    getAuthenticatedUser: async () => ({
        dbUser: { id: "agent-1", roles: fixture.roles, preferredLanguage: "en" },
        supabaseUser: {
            app_metadata: { insurance_intelligence: fixture.seat },
            user_metadata: { insurance_intelligence: paid },
        },
    }),
}))
vi.mock("@/lib/db", () => ({
    db: { policy: { findMany: fixture.policies }, accessGrant: { findMany: fixture.grants } },
}))

vi.mock("@/components/public/PublicHeader", () => ({ PublicHeader: () => null }))
vi.mock("@/components/landing/PublicMegaFooter", () => ({ PublicMegaFooter: () => null }))

import MarketDeskPage from "@/app/(protected)/market-desk/page"
import { IntelligenceLanding } from "@/components/intelligence/IntelligenceLanding"
import { IntelligenceOffer } from "@/components/intelligence/IntelligenceOffer"
import { hasPaidIntelligenceSeat } from "@/lib/intelligence/access"

const paid = {
    accountId: "agent-1",
    status: "paid",
    receiptRef: "test-reference",
    startsAt: "2020-01-01T00:00:00Z",
    paidThrough: "2099-01-01T00:00:00Z",
}

async function renderReport() {
    return renderToStaticMarkup(await MarketDeskPage({ searchParams: Promise.resolve({}) }))
}

describe("Insurance Intelligence sales and access", () => {
    it.each(["el", "en"] as const)("shows the same final price without leaking analysis in %s", (language) => {
        const pages = [
            renderToStaticMarkup(<IntelligenceLanding language={language} salesOpen />),
            renderToStaticMarkup(<IntelligenceOffer language={language} locked />),
        ]
        for (const html of pages) {
            expect(html).toContain("Stripe")
            expect(html.replace(/\s+/g, "")).toContain({ el: "49€", en: "€49" }[language])
            expect(html).not.toMatch(/checkout|free trial|δωρεάν|contact|quote|προσφορά|Ρωτήστε μας/i)
            expect(html).not.toMatch(/<table|<figure|Premium\.csv|eaee\.gr|aagora\.gr|\/report\.policywallet\.gr/i)
        }
        expect(pages[0]).toContain("source=intelligence")
        expect(pages[0]).toContain("as=agent&amp;callbackUrl=%2Fmarket-desk")
        expect(pages[1]).not.toContain("/market-desk")
    })

    it.each([
        ["el", "Συνέχεια για πληρωμή", "Διαχείριση συνδρομής"],
        ["en", "Continue to payment", "Manage subscription"],
    ] as const)("shows purchase and management in the authenticated view in %s", (language, buy, manage) => {
        const html = renderToStaticMarkup(
            <IntelligenceOffer language={language} locked billing={{ amount: 4900, portal: true }} />,
        )
        expect(html).toMatch(/49/)
        expect(html).toContain(buy)
        expect(html).toMatch(/<input(?=[^>]*name="businessCountry")(?=[^>]*required)(?=[^>]*value="GR")[^>]*>/)
        expect(html).not.toContain('checked=""')
        expect(html).toContain(manage)
        expect(html).not.toMatch(/<table|<figure|Premium\.csv|eaee\.gr|interest=intelligence|contact|προσφορά/i)
    })

    it("keeps sign-in but refuses a mismatched or unavailable offer", () => {
        const pages = [
            renderToStaticMarkup(<IntelligenceOffer language="en" locked billing={{ amount: 2650 }} />),
            renderToStaticMarkup(<IntelligenceOffer language="en" salesOpen={false} />),
        ]
        for (const html of pages) {
            expect(html).toContain("New subscriptions are currently unavailable.")
            expect(html).not.toMatch(/26.50|Continue to payment|source=intelligence/)
        }
        expect(pages[1]).toContain("Subscriber sign-in")
    })

    it("opens on the paid start date and closes at the exact end of a paid term", () => {
        const identity = { app_metadata: { insurance_intelligence: paid } }
        const start = Date.parse(paid.startsAt)
        const end = Date.parse(paid.paidThrough)
        expect(hasPaidIntelligenceSeat(identity, paid.accountId, start - 1)).toBe(false)
        expect(hasPaidIntelligenceSeat(identity, paid.accountId, start)).toBe(true)
        expect(hasPaidIntelligenceSeat(identity, paid.accountId, end - 1)).toBe(true)
        expect(hasPaidIntelligenceSeat(identity, paid.accountId, end)).toBe(false)
    })
})

describe("Market Desk role and policy visibility", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        fixture.seat = paid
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

    it.each([
        ["missing", undefined],
        ["self-declared plan", { plan: "agency" }],
        ["trial", { ...paid, status: "trial" }],
        ["revoked", { ...paid, status: "revoked" }],
        ["refunded", { ...paid, status: "refunded" }],
        ["other account", { ...paid, accountId: "agent-2" }],
        ["no receipt", { ...paid, receiptRef: "   " }],
        ["future", { ...paid, startsAt: "2098-01-01T00:00:00Z" }],
        ["expired", { ...paid, paidThrough: "2021-01-01T00:00:00Z" }],
        ["invalid expiry", { ...paid, paidThrough: "2098-02-31T00:00:00Z" }],
    ])("offers a quote but no report or portfolio for %s seats, even with matching user metadata", async (_, seat) => {
        fixture.seat = seat
        const html = await renderReport()
        expect(html).toContain("Active subscription required")
        expect(html).not.toContain("/en/contact")
        expect(html).not.toMatch(/id="(market|benchmark|rankings|outlook)"|Premium\.csv|Annual estimate|receiptRef/)
        expect(fixture.grants).not.toHaveBeenCalled()
        expect(fixture.policies).not.toHaveBeenCalled()
    })

    it.each(["policyholder", "admin", "", "invalid"])("ignores an obsolete role preference %s for an agent", async (role) => {
        fixture.active = role
        fixture.seat = undefined
        expect(await renderReport()).toContain("Active subscription required")
        expect(fixture.policies).not.toHaveBeenCalled()
    })

    it("opens the desk for a dual-role user only after switching to the agent role", async () => {
        fixture.roles = "policyholder, agent"
        const html = await renderReport()
        expect(html).toContain("Insurance Intelligence")
        expect(html).toContain('id="benchmark"')
        expect(html).toContain('id="rankings"')
        expect(html).not.toContain("test-reference")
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
