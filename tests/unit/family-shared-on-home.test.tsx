import { describe, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"
import { countFamilySharedPolicies, familySharedPolicyWhere, familyWalletsOf } from "@/lib/wallet/family-visibility"
import { SharedWithYouCard } from "@/components/dashboard/home/SharedWithYouCard"

/**
 * B9 (journeys audit 2026-11-25): the home and the wallet agree about what a
 * family member holds. The set is lib/wallet/family-visibility.ts — the one
 * /wallet lists — and the home shows its presence in «Μοιρασμένα μαζί σας».
 */

function fakeClient(memberships: Array<{ walletOwnerUserId: string; owner: { name: string | null; email: string } }>, groups: Array<{ ownerUserId: string; _count: { _all: number } }>) {
    return {
        walletMembership: { findMany: vi.fn(async (_a?: unknown) => memberships) },
        policy: { groupBy: vi.fn(async (_a?: unknown) => groups) },
    }
}

describe("the family-visible set", () => {
    it("is computePolicyAccess's family arm as a where: the owners', not deleted, not private", () => {
        expect(familySharedPolicyWhere([{ ownerUserId: "o1", ownerLabel: "Μαρία" }])).toEqual({
            ownerUserId: { in: ["o1"] },
            status: { not: "deleted" },
            privateToOwner: false,
        })
    })

    it("reads ACTIVE memberships of the member, named as the wallet names them", async () => {
        const client = fakeClient(
            [
                { walletOwnerUserId: "o1", owner: { name: "Μαρία Παπαδοπούλου", email: "maria@example.com" } },
                { walletOwnerUserId: "o2", owner: { name: null, email: "giorgos@example.com" } },
            ],
            []
        )
        const wallets = await familyWalletsOf("m1", client as any)
        expect(client.walletMembership.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { memberUserId: "m1", status: "active" } })
        )
        expect(wallets).toEqual([
            { ownerUserId: "o1", ownerLabel: "Μαρία Παπαδοπούλου" },
            { ownerUserId: "o2", ownerLabel: "giorgos@example.com" },
        ])
    })

    it("counts per wallet over that same where, and drops a wallet that shares nothing", async () => {
        const client = fakeClient(
            [
                { walletOwnerUserId: "o1", owner: { name: "Μαρία Παπαδοπούλου", email: "maria@example.com" } },
                { walletOwnerUserId: "o2", owner: { name: "Γιώργος Νικολάου", email: "g@example.com" } },
            ],
            [{ ownerUserId: "o1", _count: { _all: 3 } }]
        )
        const counted = await countFamilySharedPolicies("m1", client as any)
        expect(client.policy.groupBy).toHaveBeenCalledWith({
            by: ["ownerUserId"],
            where: { ownerUserId: { in: ["o1", "o2"] }, status: { not: "deleted" }, privateToOwner: false },
            _count: { _all: true },
        })
        expect(counted).toEqual({ total: 3, wallets: [{ ownerLabel: "Μαρία Παπαδοπούλου", count: 3 }] })
    })

    it("no membership: no policy query at all", async () => {
        const client = fakeClient([], [])
        expect(await countFamilySharedPolicies("m1", client as any)).toEqual({ total: 0, wallets: [] })
        expect(client.policy.groupBy).not.toHaveBeenCalled()
    })
})

describe("«Μοιρασμένα μαζί σας» on the home", () => {
    const home = getTranslations("el").dashboard.home
    const labels = {
        title: home.sharedWithYouTitle,
        lead: home.sharedWithYouLead,
        countOne: home.sharedWithYouCountOne,
        countMany: home.sharedWithYouCountMany,
    }

    it("one row per wallet, each a door to /wallet, the count instrumented per wallet", () => {
        const { container } = render(
            <SharedWithYouCard
                wallets={[{ ownerLabel: "Μαρία Παπαδοπούλου", count: 3 }, { ownerLabel: "Γιώργος Νικολάου", count: 1 }]}
                labels={labels}
            />
        )
        const card = screen.getByRole("region", { name: "Μοιρασμένα μαζί σας" })
        const links = within(card).getAllByRole("link")
        expect(links).toHaveLength(2)
        for (const link of links) expect(link.getAttribute("href")).toBe("/wallet")
        expect(links[0]).toHaveTextContent("Μαρία Παπαδοπούλου")
        expect(links[0]).toHaveTextContent("3 ασφαλιστήρια")
        expect(links[1]).toHaveTextContent("1 ασφαλιστήριο")
        const counts = Array.from(container.querySelectorAll('[data-count="family.sharedPolicyCount"]'))
        expect(counts.map((el) => [el.getAttribute("data-count-subject"), el.textContent])).toEqual([
            ["0", "3"],
            ["1", "1 ασφαλιστήριο"],
        ])
        for (const el of counts) expect(el.closest("a[href]")).not.toBeNull()
        // No owner id reaches the DOM — only the name the wallet already shows.
        expect(container.innerHTML).not.toMatch(/o1|o2|ownerUserId/)
    })

    it("states the page's own scope, and claims no reassurance", () => {
        expect(home.sharedWithYouLead).toContain("αφορούν μόνο τα δικά σας")
        expect(home.sharedWithYouLead).not.toMatch(/καλυμμέν|εντάξει|προστατευμέν/i)
        expect(getTranslations("en").dashboard.home.sharedWithYouLead).toContain("your own policies only")
    })

    it("renders nothing when nothing is shared — an absent row is not a claim", () => {
        const { container } = render(<SharedWithYouCard wallets={[]} labels={labels} />)
        expect(container.innerHTML).toBe("")
    })
})
