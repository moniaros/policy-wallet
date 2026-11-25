import type { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { displayPersonName } from "@/lib/wallet/policy-identity"

/**
 * What a family member can see of other people's wallets — ONE source for
 * every surface that lists or counts it (spec v2 §13).
 *
 * `computePolicyAccess` (lib/policy-access.ts) decides a SINGLE policy: an
 * active membership in the owner's wallet opens every row the owner has not
 * kept private. This module is that same arm stated as a SET, the way
 * lib/agent-visibility.ts is the set form of the agent arms.
 *
 * Why it exists (journeys audit 2026-11-25, B9): /wallet composed the family
 * set inline and the home did not compose it at all. A member with no policies
 * of their own saw the family's policies in the wallet, while the home counted
 * zero, sent them to the protection onboarding as a newcomer with nothing, and
 * showed the empty-wallet invitation. Two surfaces, two universes. Both now
 * read this module, and tests/unit/family-visibility-single-source.test.ts
 * fails on a third hand-rolled copy.
 *
 * The home's portfolio figures (facts, premium, renewals, findings) stay the
 * person's OWN rows — a recorded decision (docs/planning/V2_SPEC_ROADMAP_STATUS.md
 * §3, "§13 family dashboard merging the owner's portfolio": dashboard counts
 * stay own-only). What the home gains is the presence of what is shared, and
 * the onboarding decision made over everything the person can see.
 */

export interface FamilyWallet {
    /** Server-side only — never rendered and never handed to a client component. */
    ownerUserId: string
    /** The owner as the wallet names them: a real display name, else the email. */
    ownerLabel: string
}

type MembershipClient = Pick<typeof db, "walletMembership">
type FamilyClient = Pick<typeof db, "walletMembership" | "policy">

/** The family wallets this person is an ACTIVE member of. */
export async function familyWalletsOf(memberUserId: string, client: MembershipClient = db): Promise<FamilyWallet[]> {
    const rows = await client.walletMembership.findMany({
        where: { memberUserId, status: "active" },
        select: { walletOwnerUserId: true, owner: { select: { name: true, email: true } } },
        orderBy: { acceptedAt: "asc" },
    })
    return rows.map((row) => ({
        ownerUserId: row.walletOwnerUserId,
        ownerLabel: displayPersonName(row.owner.name) || row.owner.email,
    }))
}

/**
 * The rows of those wallets a member may open — computePolicyAccess's family
 * arm as a `where`: the owner's, not soft-deleted, not kept private.
 */
export function familySharedPolicyWhere(wallets: FamilyWallet[]): Prisma.PolicyWhereInput {
    return {
        ownerUserId: { in: wallets.map((wallet) => wallet.ownerUserId) },
        status: { not: "deleted" },
        privateToOwner: false,
    }
}

export interface FamilySharedCount {
    /** Shared policies across every wallet the person belongs to. */
    total: number
    /** One entry per wallet with at least one shared policy, in membership order. */
    wallets: Array<{ ownerLabel: string; count: number }>
}

const NONE: FamilySharedCount = { total: 0, wallets: [] }

/**
 * How many policies other people's wallets share with this person. The count
 * behind the home's «shared with you» row and its onboarding decision — the
 * same set /wallet lists, so the two cannot disagree.
 */
export async function countFamilySharedPolicies(
    memberUserId: string,
    client: FamilyClient = db
): Promise<FamilySharedCount> {
    const wallets = await familyWalletsOf(memberUserId, client)
    if (wallets.length === 0) return NONE
    const groups = await client.policy.groupBy({
        by: ["ownerUserId"],
        where: familySharedPolicyWhere(wallets),
        _count: { _all: true },
    })
    const byOwner = new Map(groups.map((group) => [group.ownerUserId, group._count._all]))
    const counted = wallets
        .map((wallet) => ({ ownerLabel: wallet.ownerLabel, count: byOwner.get(wallet.ownerUserId) ?? 0 }))
        .filter((wallet) => wallet.count > 0)
    return { total: counted.reduce((sum, wallet) => sum + wallet.count, 0), wallets: counted }
}
