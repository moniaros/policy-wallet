import { db } from "@/lib/db"
import { stripe } from "@/lib/stripe"
import { personKey, trialOfferFor } from "@/lib/billing/once-per-person"

const OFFERED = "TRIAL_CHECKOUT_OPENED"
/** A Stripe Checkout Session lives at most 24 hours. */
const SESSION_LIFE_MS = 24 * 60 * 60 * 1000

/**
 * Two payment pages opened side by side would each carry the trial. Register
 * the new one, then close every other page this person still has open. False
 * when one of them was already completed: the trial is taken and the caller
 * must not offer it again.
 */
export async function keepOnlyThisTrialCheckout(
    email: string | null,
    planType: string,
    sessionId: string
): Promise<boolean> {
    if (!email) return true
    const target = personKey(email, trialOfferFor(planType))
    // Written before the read, so of two simultaneous checkouts at least one sees the other.
    await db.activityLog.create({
        data: {
            adminUserId: "system",
            adminEmail: "",
            actionType: OFFERED,
            description: "A payment page with a free trial was opened",
            metadata: { sessionId },
            targetUserId: target,
        },
    })
    const rows = await db.activityLog.findMany({
        where: { targetUserId: target, actionType: OFFERED, timestamp: { gte: new Date(Date.now() - SESSION_LIFE_MS) } },
        select: { metadata: true },
    })
    for (const row of rows) {
        const other = (row.metadata as { sessionId?: unknown } | null)?.sessionId
        if (typeof other !== "string" || other === sessionId) continue
        const session = await stripe.checkout.sessions.retrieve(other)
        if (session.status === "complete") return false
        if (session.status !== "open") continue
        try {
            await stripe.checkout.sessions.expire(other)
        } catch {
            // Completed between the two calls is the one outcome that matters.
            if ((await stripe.checkout.sessions.retrieve(other)).status !== "expired") return false
        }
    }
    return true
}
