import { db } from "@/lib/db"
import { logger } from "@/lib/logger"
import { personHasClaimed } from "@/lib/billing/once-per-person"

export type InitialExtraction = "used" | "available" | "unavailable"

/**
 * Read-only compatibility check for accounts predating the lifetime marker.
 * Activity logs include reservations that never reached a provider. Require
 * metered success on the person's own policy, including soft-deleted policies.
 * The meter has no historical tier. Only infer Free use before the first
 * possible paid membership, never from an advisor's read of a client file.
 * New requests still need the atomic user-row claim immediately before spend.
 */
export async function initialExtractionState(userId: string, claimedAt?: Date | null): Promise<InitialExtraction> {
    if (claimedAt) return "used"
    try {
        // The same inbox on an earlier, deleted account already had its free reading.
        const person = await db.user.findUnique({ where: { id: userId }, select: { email: true } })
        if (await personHasClaimed(person?.email, "first_reading")) return "used"
        const firstRead = await db.tokenUsage.findFirst({
            where: {
                userId,
                operationType: "policy_analysis",
                totalTokens: { gt: 0 },
                policy: { ownerUserId: userId },
            },
            orderBy: { createdAt: "asc" },
            select: { createdAt: true },
        })
        if (!firstRead) return "available"
        const possibleMembership = await db.subscription.findFirst({
            where: {
                userId,
                OR: [{ createdAt: { lte: firstRead.createdAt } }, { currentPeriodStart: { lte: firstRead.createdAt } }],
                plan: { planType: { not: "agent" }, OR: [{ tierKey: null }, { tierKey: { not: "free" } }] },
            },
            select: { id: true },
        })
        return possibleMembership ? "available" : "used"
    } catch {
        logger("warn", "Could not verify the initial extraction allowance")
        return "unavailable"
    }
}
