import { db } from "@/lib/db"

/**
 * What a new purchase does to the plan somebody already pays for. It mirrors
 * `cancelPriorStripeSubscriptions` (lib/billing.ts): the old plan stops at once,
 * paid days left on it become credit, and a trial has no paid days to credit.
 */
export async function planBeingReplaced(userId: string, audience: "policyholder" | "agent") {
    const row = await db.subscription.findFirst({
        where: { userId, status: "active", stripeSubscriptionId: { not: null }, plan: { planType: audience } },
        orderBy: { createdAt: "desc" },
        select: { stripeStatus: true, plan: { select: { displayName: true } } },
    })
    return row ? { planName: row.plan.displayName, trial: row.stripeStatus === "trialing" } : null
}

export type PlanBeingReplaced = Awaited<ReturnType<typeof planBeingReplaced>>
