"use server"

/**
 * Relationship termination — owner decision from the 2026-07-21 GDPR review:
 * both sides can end an agent↔customer relationship. Termination is a STATUS
 * FLIP plus revocation of the access grants between the two people — never
 * data deletion (each side keeps their own records; erasure is a separate,
 * GDPR-governed path). A terminated relationship leaves the agent's book,
 * stops policy access and blocks new collaboration threads.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import { absoluteUrl } from "@/lib/seo/site"
import { INVITE_EXPIRY_DAYS, daysFromNow } from "@/lib/constants/time"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { emit } from "@/lib/notifications/dispatch"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { Prisma } from "@prisma/client"

type TerminationResult = { success: true } | { success: false; error: string }

async function terminateRelationship(
    relationshipId: string,
    actorUserId: string,
    actorSide: "agent" | "customer"
): Promise<TerminationResult> {
    // Ownership scope in the where clause — an id alone never suffices.
    const relationship = await db.customerRelationship.findFirst({
        where: {
            id: relationshipId,
            ...(actorSide === "agent"
                ? { agentUserId: actorUserId }
                : { policyholderUserId: actorUserId }),
        },
        select: {
            id: true, status: true, agentUserId: true, policyholderUserId: true,
            agent: { select: { email: true } }, customer: { select: { email: true } },
        },
    })

    if (!relationship) {
        return { success: false, error: "NOT_FOUND" }
    }
    if (relationship.status === "terminated") {
        return { success: true } // idempotent
    }

    const { agentUserId, policyholderUserId } = relationship

    await db.$transaction([
        db.customerRelationship.update({
            where: { id: relationship.id },
            data: { status: "terminated" },
        }),
        // A second, outstanding email must not undo a decline or disconnect.
        db.invite.updateMany({
            where: {
                consumedAt: null,
                expiresAt: { gt: new Date() },
                inviteType: { in: ["signup", "share", "policy_share", "access_grant"] },
                OR: [
                    { inviterUserId: policyholderUserId, inviteeEmail: { equals: relationship.agent.email, mode: "insensitive" } },
                    { inviterUserId: agentUserId, inviteeEmail: { equals: relationship.customer.email, mode: "insensitive" } },
                ],
            },
            data: { expiresAt: new Date() },
        }),
        // Access ends with the relationship, in both directions.
        db.accessGrant.updateMany({
            where: {
                status: "active",
                OR: [
                    { granterUserId: policyholderUserId, granteeUserId: agentUserId },
                    { granterUserId: agentUserId, granteeUserId: policyholderUserId },
                ],
            },
            data: { status: "revoked", revokedAt: new Date() },
        }),
        // A health snapshot the customer shared dies with the relationship too
        // (prevention brief P2) — revoked AND emptied, in the same transaction.
        db.healthShare.updateMany({
            where: { relationshipId: relationship.id, status: "active" },
            data: { status: "revoked", snapshot: Prisma.DbNull, revokedAt: new Date() },
        }),
        db.activityLog.create({
            data: {
                adminUserId: actorUserId,
                adminEmail: "security",
                actionType: "RELATIONSHIP_TERMINATED",
                description: `Relationship ${relationship.id} terminated by the ${actorSide}`,
                metadata: { relationshipId: relationship.id, actorSide },
            },
        }),
    ])

    logger("info", "Customer relationship terminated", {
        relationshipId: relationship.id,
        actorSide,
    })

    // Tell the OTHER party. Ending a relationship revokes the grants between
    // the two people in the same transaction above, so one side simply stops
    // seeing the other — the advisor disappears from the customer's /agent, or
    // the customer disappears from the agent's book — and until now neither
    // event left any trace on the side it happened TO (PW-BRIDGE-01 I-05, I-06).
    // `advisor_assigned` is transactional because gaining sight of someone's
    // policies is a thing they are entitled to know; losing it is the same fact
    // in reverse. Best-effort: the relationship has already ended, and a failed
    // notification must not report the termination as failed.
    const affectedUserId = actorSide === "agent" ? policyholderUserId : agentUserId
    try {
        const actor = await db.user.findUnique({
            where: { id: actorUserId },
            select: { name: true },
        })
        const actorName = displayPersonName(actor?.name)
        await emit({
            event: "advisor_relationship_ended",
            userId: affectedUserId,
            title: {
                el: "Η συνεργασία τερματίστηκε",
                en: "The connection has ended",
            },
            message:
                actorSide === "agent"
                    ? {
                          el: `${actorName || "Ο σύμβουλός σας"} τερμάτισε τη συνεργασία. Δεν έχει πλέον πρόσβαση στα ασφαλιστήριά σας.`,
                          en: `${actorName || "Your advisor"} ended the connection and no longer has access to your policies.`,
                      }
                    : {
                          el: `${actorName || "Ο πελάτης"} τερμάτισε τη συνεργασία. Δεν έχετε πλέον πρόσβαση στα ασφαλιστήριά του.`,
                          en: `${actorName || "The client"} ended the connection. You no longer have access to their policies.`,
                      },
            dedupeKey: `relationship_ended:${relationship.id}`,
        })
    } catch (e: any) {
        logger("error", "Relationship-ended notification failed", {
            relationshipId: relationship.id,
            error: e?.message,
        })
    }

    return { success: true }
}

/** Agent removes a customer from their book. */
export async function terminateRelationshipAsAgent(relationshipId: string): Promise<TerminationResult> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, error: "UNAUTHORIZED" }

    const result = await terminateRelationship(relationshipId, auth.dbUser.id, "agent")
    if (result.success) {
        revalidatePath("/customers")
        revalidatePath("/dashboard")
    }
    return result
}

/**
 * The policyholder accepts an advisor's request to connect (journeys audit A12).
 *
 * `addCustomer` creates a `pending_activation` relationship to any account by
 * email — by design not consent from that person — and until this action the
 * only ways to accept were an invite link (which dead-ended for an existing
 * account) or a typed code. The home and /agent now show the request with
 * Αποδοχή / Απόρριψη; declining is `disconnectFromAgent` (termination revokes
 * the grants in the same transaction, CLAUDE.md).
 *
 * The subject is the session, never a parameter: only the policyholder of the
 * relationship can accept it, and only while it is pending.
 */
export async function acceptAdvisorRelationship(
    relationshipId: string
): Promise<{ success: true } | { success: false; error: "UNAUTHORIZED" | "NOT_FOUND" | "NOT_PENDING" | "EMAIL_NOT_VERIFIED" }> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, error: "UNAUTHORIZED" }
    if (typeof relationshipId !== "string" || relationshipId.length === 0) return { success: false, error: "NOT_FOUND" }

    // Accepting opens this account to an advisor's documents, so it needs an
    // address the APP has seen proven — its own emailed link, an emailed
    // sign-in, or a provider that verified it. A password does not prove an
    // inbox: with autoconfirm on, anyone can register an address before its
    // owner does, then accept the advisor who adds the real person and receive
    // their policies (security review 2026-11-25, H1). Refused, the person gets
    // the link that proves it.
    if (!auth.dbUser.emailVerified) {
        const { resendVerificationEmail } = await import("@/app/auth/actions")
        await resendVerificationEmail(auth.dbUser.email, resolveUserLanguage(auth.dbUser.preferredLanguage)).catch(() => null)
        return { success: false, error: "EMAIL_NOT_VERIFIED" }
    }

    // Ownership scope in the where clause — an id alone never suffices.
    const relationship = await db.customerRelationship.findFirst({
        where: { id: relationshipId, policyholderUserId: auth.dbUser.id },
        select: { id: true, status: true, agentUserId: true },
    })
    if (!relationship) return { success: false, error: "NOT_FOUND" }
    if (relationship.status === "active") return { success: true } // idempotent
    if (relationship.status !== "pending_activation") return { success: false, error: "NOT_PENDING" }

    // The same two fields an accepted invite sets (lib/invites/redeem-invite.ts).
    const [flipped] = await db.$transaction([
        db.customerRelationship.updateMany({
            where: { id: relationship.id, status: "pending_activation" },
            data: { status: "active", activationStatus: "activated" },
        }),
        db.invite.updateMany({
            where: {
                inviterUserId: relationship.agentUserId,
                inviteeEmail: { equals: auth.dbUser.email, mode: "insensitive" },
                inviteType: "signup", relationshipType: "agent_client",
                consumedAt: null, expiresAt: { gt: new Date() },
            },
            data: { consumedAt: new Date(), inviteeUserId: auth.dbUser.id },
        }),
    ])
    if (flipped.count > 0) {
        const { announceRelationshipActivated } = await import("@/lib/invites/redeem-invite")
        await announceRelationshipActivated({
            customerUserId: auth.dbUser.id,
            advisorUserId: relationship.agentUserId,
            dedupeSuffix: `accepted:${relationship.id}`,
        })
    }

    revalidatePath("/agent")
    revalidatePath("/dashboard")
    return { success: true }
}

/** Policyholder disconnects from their advisor. */
export async function disconnectFromAgent(relationshipId: string): Promise<TerminationResult> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, error: "UNAUTHORIZED" }

    const result = await terminateRelationship(relationshipId, auth.dbUser.id, "customer")
    if (result.success) {
        revalidatePath("/agent")
    }
    return result
}

/**
 * The customer decides whether this advisor may know that unshared policies
 * EXIST — a count, never an identity (halt H-B2).
 *
 * The halt asked whether the agent side should say «this client also holds
 * policies you cannot see». The platform saying it on its own is new
 * information about someone's record that they never shared, so it does not.
 * The customer saying it is a disclosure like any other share, so they can —
 * from the same page that lists what the advisor already sees, off by default,
 * and reversible in one tap.
 *
 * `relationshipId` names the relationship, never the acting user: the subject
 * is derived from the session and must BE the policyholder. An advisor calling
 * this for their own relationship is refused — the whole point is that the
 * disclosure is not theirs to make.
 */
export async function setUnsharedCountDisclosure(
    relationshipId: string,
    disclosed: boolean
): Promise<{ success: true; disclosed: boolean } | { success: false; error: "UNAUTHORIZED" | "NOT_FOUND" }> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, error: "UNAUTHORIZED" }

    const relationship = await db.customerRelationship.findUnique({
        where: { id: relationshipId },
        select: { id: true, policyholderUserId: true },
    })
    if (!relationship) return { success: false, error: "NOT_FOUND" }
    if (relationship.policyholderUserId !== auth.dbUser.id) return { success: false, error: "UNAUTHORIZED" }

    await db.customerRelationship.update({
        where: { id: relationshipId },
        data: { unsharedCountDisclosed: disclosed },
    })

    revalidatePath("/agent")
    // The advisor's own view of this customer changes with it.
    revalidatePath(`/customers/${auth.dbUser.id}`)
    return { success: true, disclosed }
}

const AdvisorEmailSchema = z.string().trim().toLowerCase().email()

type InviteAdvisorResult =
    | { success: true; emailDelivered: boolean; inviteLink?: string; alreadyConnected?: boolean }
    | { success: false; error: "unauthorized" | "invalid_email" | "self" | "rate_limited" }

/**
 * Policyholder invites their insurance advisor by email (the inverse of the
 * agent→client invite). Creates a `signup`/`client_agent` Invite and emails the
 * advisor a secure /invite/<token> link. On acceptance `redeemInvite` makes the
 * advisor an agent and connects them (see app/auth/actions.ts). The relationship
 * is created at redeem time (keyed to the advisor's real id), so nothing is
 * pre-created here.
 */
export async function inviteAdvisorByEmail(rawEmail: string): Promise<InviteAdvisorResult> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth) return { success: false, error: "unauthorized" }
    const { dbUser } = auth

    const parsed = AdvisorEmailSchema.safeParse(rawEmail)
    if (!parsed.success) return { success: false, error: "invalid_email" }
    const email = normalizeEmail(parsed.data)

    // Can't invite yourself as your own advisor.
    if (dbUser.email && email === normalizeEmail(dbUser.email)) {
        return { success: false, error: "self" }
    }

    // Sends an email — cap per inviter to prevent email-bombing an address.
    const { rateLimit } = await import("@/lib/rate-limit")
    const limit = await rateLimit(dbUser.id, 20, 60 * 60 * 1000, `advisor-invite:${dbUser.id}`)
    if (!limit.success) return { success: false, error: "rate_limited" }

    // Already connected to this advisor? Friendly no-op (no duplicate invite/email).
    const existingAdvisor = await db.user.findUnique({ where: { email }, select: { id: true } })
    if (existingAdvisor) {
        const rel = await db.customerRelationship.findUnique({
            where: {
                agentUserId_policyholderUserId: {
                    agentUserId: existingAdvisor.id,
                    policyholderUserId: dbUser.id,
                },
            },
            select: { status: true },
        })
        if (rel && rel.status === "active") {
            return { success: true, emailDelivered: false, alreadyConnected: true }
        }
    }

    const invite = await db.invite.create({
        data: {
            inviterUserId: dbUser.id,
            inviteeEmail: email,
            token: crypto.randomUUID().replace(/-/g, ""),
            inviteType: "signup",
            relationshipType: "client_agent",
            expiresAt: daysFromNow(INVITE_EXPIRY_DAYS),
        },
    })

    // sendEmail returns { success:false } rather than throwing — surface the
    // delivery state + a copyable fallback link so the policyholder never sees
    // "sent" when the advisor got nothing (same pattern as createAgentInvite).
    let emailDelivered = false
    try {
        const { sendAdvisorInviteEmail } = await import("@/lib/email/invite-emails")
        const result = await sendAdvisorInviteEmail({
            to: email,
            token: invite.token,
            inviterName: dbUser.name || dbUser.email,
            language: resolveUserLanguage(dbUser.preferredLanguage),
        })
        emailDelivered = result.success
    } catch (error) {
        logger("error", "Failed to send advisor invite email", {
            error: error instanceof Error ? error.message : String(error),
        })
    }

    return {
        success: true,
        emailDelivered,
        inviteLink: emailDelivered ? undefined : absoluteUrl(`/invite/${invite.token}`),
    }
}
