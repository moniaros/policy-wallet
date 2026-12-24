import { verifiedSubscriptionRate, type SubscriptionRate, type TrialRate } from "./subscription-rate"
import { fulfillCheckoutSession } from "@/lib/billing"
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"
import { configuredStripeMode } from "@/lib/pricing/stripe-mode"
import { stripe } from "@/lib/stripe"

type CheckoutResult =
    | { state: "pending" | "unverified" | "tokens" | "report" }
    | { state: "subscription"; planId: string; feature?: string; planName: string; rate?: SubscriptionRate; renewsAt?: string; trialRate?: TrialRate }

// Fulfillment can be a no-op (duplicate delivery, cancelled plan, missing
// purchase). Show success only for a matching, persisted entitlement.
export async function checkoutResult(userId: string, id: string): Promise<CheckoutResult> {
    const unverified = { state: "unverified" } as const
    if (typeof id !== "string" || !/^cs_(live|test)_[a-zA-Z0-9_]{1,240}$/.test(id) ||
        configuredStripeMode() === "unconfigured") return unverified
    try {
        const session = await stripe.checkout.sessions.retrieve(id, { expand: ["subscription"] })
        const meta = session.metadata
        if (session.id !== id || !meta || meta.userId !== userId || session.status !== "complete") return unverified
        if (session.payment_status === "unpaid") return { state: "pending" }
        if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return unverified

        const purchase = { userId, stripeSessionId: id, status: "completed" }
        if (session.mode === "payment" && meta.type === "report_unlock" && meta.policyId) {
            await fulfillCheckoutSession(session)
            const record = await db.reportUnlockPurchase.findFirst({
                where: {
                    ...purchase, policyId: meta.policyId,
                    policy: { ownerUserId: userId, reportUnlockedAt: { not: null }, status: { not: "deleted" } },
                },
                select: { id: true },
            })
            return record ? { state: "report" } : unverified
        }
        if (session.mode === "payment" && /^[1-9]\d*$/.test(meta.tokensPurchased ?? "") &&
            Number.isSafeInteger(Number(meta.tokensPurchased))) {
            await fulfillCheckoutSession(session)
            const record = await db.tokenPurchase.findFirst({
                where: { ...purchase, tokensPurchased: BigInt(meta.tokensPurchased) },
                select: { id: true },
            })
            return record ? { state: "tokens" } : unverified
        }
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id
        if (session.mode !== "subscription" || !subscriptionId || !meta.planId) return unverified
        await fulfillCheckoutSession(session)
        const active = await db.subscription.findFirst({
            where: {
                userId, stripeSubscriptionId: subscriptionId, planId: meta.planId,
                status: "active", currentPeriodEnd: { gt: new Date() },
            },
            select: { currentPeriodEnd: true, autoRenew: true, plan: { select: { displayName: true } } },
        })
        if (!active) return unverified
        const customer = typeof session.customer === "string" ? session.customer : session.customer?.id
        const rate = customer && session.subscription && typeof session.subscription !== "string"
            ? verifiedSubscriptionRate(session.subscription, subscriptionId, customer)
            : null
        return {
            state: "subscription", planId: meta.planId, feature: meta.feature, planName: active.plan.displayName,
            ...(rate ? { rate } : {}),
            ...(active.autoRenew ? { renewsAt: active.currentPeriodEnd.toISOString() } : {}),
            ...(rate?.trial ? { trialRate: { ...rate, trial: rate.trial } } : {}),
        }
    } catch {
        logger("warn", "Checkout return could not be verified")
        return unverified
    }
}
