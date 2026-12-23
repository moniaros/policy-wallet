"use server"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { revalidatePath } from "next/cache"
import { isAgentRole } from "@/lib/auth/require-agent"
import { addressAsName } from "@/lib/identity/synthetic-email"
import { logger } from "@/lib/logger"
import type { TeamRole } from "@/lib/services/team.service"

type TeamActionResult = { success?: boolean; error?: string }

/**
 * What a refusal means to the person who asked. The service throws sentences;
 * only a refusal named here reaches the screen, so an unexpected failure can
 * never put a database message in front of an advisor.
 */
const REFUSALS: Record<string, string> = {
    UPGRADE_REQUIRED: "UPGRADE_REQUIRED",
    EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
    INVALID_INPUT: "INVALID_INPUT",
    "No user found with that email. They must register first.": "NOT_REGISTERED",
    "User must have agent role to join a team": "NOT_AN_ADVISOR",
    "User already belongs to a team": "ALREADY_IN_TEAM",
    "No pending invite found": "NO_INVITE",
    "Managers cannot invite other managers": "NOT_ALLOWED",
    "Insufficient permissions to invite team members": "NOT_ALLOWED",
    "Members cannot remove other members": "NOT_ALLOWED",
    "Managers cannot remove other managers": "NOT_ALLOWED",
    "Only the owner can change roles": "NOT_ALLOWED",
    "Only owners and managers can transfer customers": "NOT_ALLOWED",
    "Customer does not belong to your team": "CLIENT_MOVED",
    "Relationship not found": "CLIENT_MOVED",
    "Target agent is not in your team": "NOT_IN_TEAM",
    ALREADY_THEIR_CLIENT: "ALREADY_THEIR_CLIENT",
    ADVISOR_FULL: "ADVISOR_FULL",
}

function refusal(action: string, e: unknown) {
    const message = e instanceof Error ? e.message : String(e)
    const code = REFUSALS[message]
    if (!code) logger("error", "Team action failed", { action, error: message })
    return { error: code ?? "FAILED" }
}

/** Ownership is never handed out from here, and nothing else is a role. */
const isAssignable = (role: unknown): role is TeamRole => role === "member" || role === "manager"

/** Every action here belongs to advisors; the page hiding a button is not a check. */
function assertAdvisor(roles: string) {
    if (!isAgentRole(roles)) throw new Error("Insufficient permissions to invite team members")
}

export async function getTeamData() {
    const { dbUser } = await getAuthenticatedUser()
    const { getTeamOverview } = await import("@/lib/services/team.service")
    return getTeamOverview(dbUser.id)
}

export async function createAgencyAction(data: {
    name: string
    website?: string
    phone?: string
    address?: string
    taxId?: string
}): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { createAgency } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        // Only the fields the form has: `data` arrives from the browser.
        const field = (value: unknown, max: number) => {
            if (value === undefined || value === null) return undefined
            if (typeof value !== "string" || value.trim().length > max) throw new Error("INVALID_INPUT")
            return value.trim() || undefined
        }
        const name = field(data?.name, 120)
        if (!name) throw new Error("INVALID_INPUT")
        await createAgency(dbUser.id, {
            name,
            website: field(data.website, 200),
            phone: field(data.phone, 40),
            address: field(data.address, 300),
            taxId: field(data.taxId, 20),
        })
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("createAgencyAction", e)
    }
}

export async function inviteMemberAction(email: string, role: TeamRole = "member"): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { inviteTeamMember } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        if (typeof email !== "string" || !email.includes("@") || email.length > 254 || !isAssignable(role)) throw new Error("INVALID_INPUT")
        await inviteTeamMember(dbUser.id, email, role)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("inviteMemberAction", e)
    }
}

export async function acceptInviteAction(): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { acceptTeamInvite } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        await acceptTeamInvite(dbUser.id)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("acceptInviteAction", e)
    }
}

export async function declineInviteAction(): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { declineTeamInvite } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        await declineTeamInvite(dbUser.id)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("declineInviteAction", e)
    }
}

export async function removeMemberAction(memberUserId: string): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { removeTeamMember } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        await removeTeamMember(dbUser.id, memberUserId)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("removeMemberAction", e)
    }
}

export async function updateRoleAction(memberUserId: string, newRole: TeamRole): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { updateMemberRole } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        if (!isAssignable(newRole)) throw new Error("INVALID_INPUT")
        await updateMemberRole(dbUser.id, memberUserId, newRole)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("updateRoleAction", e)
    }
}

/** Loaded when someone opens the dialog, not with the page: a book can be hundreds of names. */
export async function getMemberClientsAction(memberUserId: string): Promise<{ clients?: { id: string; name: string }[]; error?: string }> {
    const { dbUser } = await getAuthenticatedUser()
    const { getMemberClients } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        if (typeof memberUserId !== "string" || !memberUserId) throw new Error("INVALID_INPUT")
        return { clients: await getMemberClients(dbUser.id, memberUserId) }
    } catch (e) {
        return refusal("getMemberClientsAction", e)
    }
}

export async function transferCustomerAction(relationshipId: string, newAgentUserId: string): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { transferCustomer } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        if ([relationshipId, newAgentUserId].some((id) => typeof id !== "string" || !id)) throw new Error("INVALID_INPUT")
        await transferCustomer(dbUser.id, relationshipId, newAgentUserId)
        revalidatePath("/team")
        revalidatePath("/customers")
        return { success: true }
    } catch (e) {
        return refusal("transferCustomerAction", e)
    }
}

export async function leaveTeamAction(): Promise<TeamActionResult> {
    const { dbUser } = await getAuthenticatedUser()
    const { leaveTeam } = await import("@/lib/services/team.service")

    try {
        assertAdvisor(dbUser.roles)
        await leaveTeam(dbUser.id)
        revalidatePath("/team")
        return { success: true }
    } catch (e) {
        return refusal("leaveTeamAction", e)
    }
}

// ── Shared pipeline for team view ──

export async function getTeamPipeline() {
    const { dbUser } = await getAuthenticatedUser()
    const { getTeamMemberIds, isTeamManager } = await import("@/lib/services/team.service")
    const { db } = await import("@/lib/db")
    const { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } = await import("@/lib/agent-consent")

    const canSeeAll = await isTeamManager(dbUser.id)
    const memberIds = canSeeAll ? await getTeamMemberIds(dbUser.id) : [dbUser.id]

    const opportunities = await db.opportunity.findMany({
        where: { ownerAgentUserId: { in: memberIds } },
        include: {
            owner: { select: { id: true, name: true, email: true, image: true } },
            relationship: {
                include: {
                    customer: { select: { id: true, name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } },
                },
            },
        },
        orderBy: { updatedAt: "desc" },
        take: 100,
    })

    // The identity rule, judged for the advisor who owns each opportunity: a
    // person who never accepted them shows as the email that advisor typed.
    const { getVisiblePolicyCountsByOwner } = await import("@/lib/agent-visibility")
    const customerIds = [...new Set(opportunities.map((o) => o.relationship.customer.id))]
    const visibleByAgent = new Map(await Promise.all([...new Set(opportunities.map((o) => o.ownerAgentUserId))].map(
        async (agentId) => [agentId, await getVisiblePolicyCountsByOwner(agentId, customerIds)] as const
    )))

    return opportunities.map((o) => ({
        id: o.id,
        status: o.status,
        lineOfBusiness: o.lineOfBusiness,
        estimatedPremium: o.estimatedPremium ? Number(o.estimatedPremium) : null,
        wonPremium: o.wonPremium ? Number(o.wonPremium) : null,
        customerName: presentCustomerIdentity(
            o.relationship,
            o.relationship.customer,
            visibleByAgent.get(o.ownerAgentUserId)?.get(o.relationship.customer.id) ?? 0
        ).name,
        agentName: o.owner.name || addressAsName(o.owner.email),
        agentId: o.owner.id,
        agentPhoto: o.owner.image,
        updatedAt: o.updatedAt.toISOString(),
        notes: o.notes,
    }))
}
