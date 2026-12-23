/**
 * Every free trial and every free first reading is given ONCE PER PERSON
 * (owner decision, 2026-12-23).
 *
 * "Person" is the inbox, not the account: deleting an account and signing up
 * again, or signing up with a "+tag" of the same address, is the same person.
 * So a claim cannot live on the user row, which erasure empties. It is one
 * activity_logs row whose target is a KEYED HASH of the normalised address:
 * the address cannot be read back from it, and the row names no account. The
 * privacy policy lists it under retention (lib/legal/legal-content.ts).
 *
 * What this cannot see: the same human with a second, unrelated address.
 */
import { createHmac } from "node:crypto"
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"
import { TRIAL_DAYS_BY_PLAN } from "@/lib/billing/trial-plans"

export type FreeOffer = "trial_policyholder" | "trial_agent" | "first_reading"

const CLAIMED = "FREE_OFFER_CLAIMED"

export function trialOfferFor(planType: string): FreeOffer {
    return planType === "agent" ? "trial_agent" : "trial_policyholder"
}

/** One spelling per inbox: case, "+tags", and the dots Gmail ignores. */
export function normalizeInbox(email: string): string {
    const [rawLocal = "", rawDomain = ""] = email.trim().toLowerCase().split("@")
    const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain
    const local = rawLocal.split("+")[0] || rawLocal
    return `${domain === "gmail.com" ? local.replace(/\./g, "") : local}@${domain}`
}

export function personKey(email: string, offer: FreeOffer): string {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
    if (!secret) throw new Error("AUTH_SECRET is required to record a free offer")
    return `person:${createHmac("sha256", secret).update(`${offer}:${normalizeInbox(email)}`).digest("hex")}`
}

export async function personHasClaimed(email: string | null | undefined, offer: FreeOffer): Promise<boolean> {
    if (!email) return false
    const row = await db.activityLog.findFirst({
        where: { targetUserId: personKey(email, offer), actionType: CLAIMED },
        select: { id: true },
    })
    return Boolean(row)
}

/** Record a claim. Never throws: it runs after the person already has what they were given. */
export async function recordClaim(email: string | null | undefined, offer: FreeOffer): Promise<void> {
    if (!email) return
    try {
        if (await personHasClaimed(email, offer)) return
        await db.activityLog.create({
            data: {
                // Deliberately no account id: the row must outlive the account without pointing at it.
                adminUserId: "system",
                adminEmail: "",
                actionType: CLAIMED,
                description: "A once-per-person free offer was used",
                metadata: { offer },
                targetUserId: personKey(email, offer),
            },
        })
    } catch (error) {
        logger("error", "Could not record a once-per-person claim", {
            offer,
            error: error instanceof Error ? error.message : String(error),
        })
    }
}

/** Has this account ever been on a plan of this kind that comes with a trial? In any state, however granted. */
async function accountHadTrialPlan(userId: string, planType: string): Promise<boolean> {
    const row = await db.subscription.findFirst({
        where: {
            userId,
            plan: { planType, OR: [{ trialDays: { gt: 0 } }, { id: { in: Object.keys(TRIAL_DAYS_BY_PLAN) } }] },
        },
        select: { id: true },
    })
    return Boolean(row)
}

/** May this person still start a free trial of a plan of this kind? */
export async function trialAvailable(
    user: { id: string; email: string | null },
    planType: string
): Promise<boolean> {
    const [hadPlan, claimed] = await Promise.all([
        accountHadTrialPlan(user.id, planType),
        personHasClaimed(user.email, trialOfferFor(planType)),
    ])
    return !hadPlan && !claimed
}

/** Before erasure empties the row: what this account used, kept against the inbox alone. */
export async function carryClaimsThroughErasure(userId: string, email: string): Promise<void> {
    try {
        const [policyholder, agent, user] = await Promise.all([
            accountHadTrialPlan(userId, "policyholder"),
            accountHadTrialPlan(userId, "agent"),
            db.user.findUnique({ where: { id: userId }, select: { trialAnalysisUsedAt: true } }),
        ])
        if (policyholder) await recordClaim(email, "trial_policyholder")
        if (agent) await recordClaim(email, "trial_agent")
        if (user?.trialAnalysisUsedAt) await recordClaim(email, "first_reading")
    } catch (error) {
        // The right to erasure wins over the offer rule.
        logger("error", "Could not carry free-offer claims through erasure", {
            error: error instanceof Error ? error.message : String(error),
        })
    }
}
