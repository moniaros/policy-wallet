import { db } from "@/lib/db"

export interface LatestContract {
    planId: string
    planName: string
    /** "past_due": paid for, but the last charge failed. */
    status: string
    billing: "monthly" | "annual"
}

const DAY_MS = 86_400_000

/**
 * The newest plan this person bought here, on the wallet or the professional
 * side, whatever became of it. Somebody who has already been a customer is not
 * a newcomer: what they picked at sign-up is old news, and a failed charge is
 * a card to update, not a plan to sell.
 */
export async function latestContract(userId: string, audience: "policyholder" | "agent"): Promise<LatestContract | null> {
    const row = await db.subscription.findFirst({
        where: { userId, provider: "stripe", stripeSubscriptionId: { not: null }, plan: { planType: audience } },
        orderBy: { createdAt: "desc" },
        select: {
            planId: true, status: true, currentPeriodStart: true, currentPeriodEnd: true,
            plan: { select: { displayName: true } },
        },
    })
    if (!row) return null
    const days = (row.currentPeriodEnd.getTime() - row.currentPeriodStart.getTime()) / DAY_MS
    return { planId: row.planId, planName: row.plan.displayName, status: row.status, billing: days > 300 ? "annual" : "monthly" }
}
