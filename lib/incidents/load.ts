import { db } from "@/lib/db"
import { familySharedPolicyWhere, familyWalletsOf } from "@/lib/wallet/family-visibility"
import type { IncidentPolicyRow } from "./guide"

const select = {
    id: true,
    ownerUserId: true,
    nickname: true,
    insurerName: true,
    policyNumber: true,
    lineOfBusiness: true,
    status: true,
    startDate: true,
    endDate: true,
    acordData: true,
} as const

/**
 * The person's own policies plus the ones family wallets share with them: the car
 * that breaks down is as often a partner's. Same set as /wallet, from the same source.
 */
export async function loadIncidentPolicies(userId: string): Promise<IncidentPolicyRow[]> {
    const wallets = await familyWalletsOf(userId)
    const [own, shared] = await Promise.all([
        db.policy.findMany({
            where: { ownerUserId: userId, status: { notIn: ["deleted", "analyzing"] } },
            select,
            orderBy: { endDate: "asc" },
        }),
        wallets.length === 0
            ? []
            : db.policy.findMany({ where: familySharedPolicyWhere(wallets), select, orderBy: { endDate: "asc" } }),
    ])
    const ownerName = new Map(wallets.map((wallet) => [wallet.ownerUserId, wallet.ownerLabel]))
    return [
        ...own.map((row) => ({ ...row, sharedBy: null })),
        // One still being read has placeholder dates; the owner's own arm leaves it out in the query.
        ...shared.filter((row) => row.status !== "analyzing").map((row) => ({ ...row, sharedBy: ownerName.get(row.ownerUserId) ?? null })),
    ]
}
