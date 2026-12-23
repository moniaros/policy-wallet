import { db } from "@/lib/db"
import { displayPersonName } from "@/lib/wallet/policy-identity"

export interface InvitationSummary {
    kind: "policy" | "family" | "advisor" | "client"
    /** Who sent it, when they have given a name. */
    inviter: string | null
}

/**
 * What the person holding an invitation link has been invited to, for the page
 * that asks them to register. Null for a link that no longer works. It says who
 * sent it and nothing about the policy: the link is not proof of the inbox.
 */
export async function describeInvite(token: unknown): Promise<InvitationSummary | null> {
    if (typeof token !== "string" || !token) return null
    const invite = await db.invite.findUnique({
        where: { token },
        select: { inviteType: true, relationshipType: true, consumedAt: true, expiresAt: true, inviter: { select: { name: true } } },
    })
    if (!invite || invite.consumedAt || invite.expiresAt < new Date()) return null
    const kind = ["share", "policy_share", "access_grant"].includes(invite.inviteType) ? "policy"
        : invite.inviteType === "family" ? "family"
            : invite.inviteType !== "signup" ? null
                : invite.relationshipType === "client_agent" ? "advisor" : "client"
    return kind && { kind, inviter: displayPersonName(invite.inviter.name)?.slice(0, 80) || null }
}
