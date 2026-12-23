
import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { getVisiblePolicyCountsByOwner, liveAgentRelationshipsWhere, relationshipEnded } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import { sendNotification } from "@/lib/notifications"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { logger } from "@/lib/logger"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { addressAsName } from "@/lib/identity/synthetic-email"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { Prisma } from "@prisma/client"

// ────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────

export interface TeamMember {
    id: string
    userId: string
    name: string
    email: string
    role: "owner" | "manager" | "member"
    status: "active" | "suspended" | "invited"
    photoUrl?: string
    joinedAt: string | null
    customerCount: number
    pipelineValue: number
    wonValue: number
    revenueVisible: boolean
}

export interface TeamOverview {
    tenantId: string
    tenantName: string
    viewerRole: TeamRole
    revenueScope: "team" | "own"
    members: TeamMember[]
    stats: {
        totalMembers: number
        activeMembers: number
        totalCustomers: number
        totalPipeline: number
        totalWon: number
    }
}

export type TeamRole = "owner" | "manager" | "member"

// ────────────────────────────────────────────────
// Permission checks
// ────────────────────────────────────────────────

export async function getUserTenantMembership(userId: string) {
    return db.tenantMembership.findFirst({
        where: { userId, status: "active" },
        include: { tenant: true },
    })
}

export async function isTeamManager(userId: string): Promise<boolean> {
    const membership = await getUserTenantMembership(userId)
    return membership?.role === "owner" || membership?.role === "manager"
}

export async function isTeamOwner(userId: string): Promise<boolean> {
    const membership = await getUserTenantMembership(userId)
    return membership?.role === "owner"
}

export async function getTeamMemberIds(userId: string): Promise<string[]> {
    const membership = await getUserTenantMembership(userId)
    if (!membership) return [userId]

    const members = await db.tenantMembership.findMany({
        where: { tenantId: membership.tenantId, status: "active" },
        select: { userId: true },
    })

    return members.map((m) => m.userId)
}

// ────────────────────────────────────────────────
// Agency creation
// ────────────────────────────────────────────────

export async function createAgency(ownerUserId: string, data: {
    name: string
    logoUrl?: string
    brandColor?: string
    website?: string
    phone?: string
    address?: string
    taxId?: string
}) {
    // Check if user already has a team
    const existing = await getUserTenantMembership(ownerUserId)
    if (existing) {
        throw new Error("User already belongs to a team")
    }

    // Agency/team creation (group-admin capability) is a plan upgrade: only
    // tiers whose teamMembers entitlement exceeds 1 (agent_pro: 3, agency:
    // unlimited) can create a tenant.
    const entitlements = await resolveAgentEntitlements(ownerUserId)
    const teamLimit = entitlements.limits.teamMembers
    if (teamLimit !== null && teamLimit <= 1) {
        throw new Error("UPGRADE_REQUIRED")
    }

    const tenant = await db.tenant.create({
        data: {
            name: data.name,
            type: "agency",
            logoUrl: data.logoUrl,
            brandColor: data.brandColor || "#10b981",
            website: data.website,
            phone: data.phone,
            address: data.address,
            taxId: data.taxId,
            members: {
                create: {
                    userId: ownerUserId,
                    role: "owner",
                    status: "active",
                    joinedAt: new Date(),
                },
            },
        },
        include: { members: true },
    })

    return tenant
}

// ────────────────────────────────────────────────
// Team member management
// ────────────────────────────────────────────────

export async function inviteTeamMember(
    inviterUserId: string,
    inviteeEmail: string,
    role: TeamRole = "member"
) {
    const membership = await getUserTenantMembership(inviterUserId)
    if (!membership || (membership.role !== "owner" && membership.role !== "manager")) {
        throw new Error("Insufficient permissions to invite team members")
    }

    // Cannot invite as owner
    if (role === "owner") {
        throw new Error("Cannot invite as owner")
    }

    // Manager cannot invite another manager
    if (membership.role === "manager" && role === "manager") {
        throw new Error("Managers cannot invite other managers")
    }

    // Find user by email
    const invitee = await db.user.findUnique({ where: { email: normalizeEmail(inviteeEmail) }, select: { id: true, roles: true } })
    if (!invitee) {
        throw new Error("No user found with that email. They must register first.")
    }

    // Check if agent
    if (!invitee.roles.includes("agent")) {
        throw new Error("User must have agent role to join a team")
    }

    // Check if already in a team
    const existingMembership = await db.tenantMembership.findFirst({
        where: { userId: invitee.id, status: { in: ["active", "invited"] } },
    })
    if (existingMembership) {
        throw new Error("User already belongs to a team")
    }

    // Enforce the plan's team-size entitlement. The seat count is checked
    // against the tenant OWNER's plan — the tenant's capacity is theirs.
    const owner = await db.tenantMembership.findFirst({
        where: { tenantId: membership.tenantId, role: "owner" },
        select: { userId: true },
    })
    if (owner) {
        const ownerEntitlements = await resolveAgentEntitlements(owner.userId)
        const seatLimit = ownerEntitlements.limits.teamMembers
        if (seatLimit !== null) {
            const seatCount = await db.tenantMembership.count({
                where: { tenantId: membership.tenantId, status: { in: ["active", "invited"] } },
            })
            if (seatCount >= seatLimit) {
                throw new Error("UPGRADE_REQUIRED")
            }
        }
    }

    const newMembership = await db.tenantMembership.create({
        data: {
            tenantId: membership.tenantId,
            userId: invitee.id,
            role,
            status: "invited",
            invitedBy: inviterUserId,
            invitedAt: new Date(),
        },
    })

    // Notify invitee
    await sendNotification({
        userId: invitee.id,
        eventType: "team_invite",
        title: {
            el: `Πρόσκληση στην ομάδα ${membership.tenant.name}`,
            en: `Team invite from ${membership.tenant.name}`,
        },
        message: {
            el: `Σας προσκάλεσαν να συμμετάσχετε στην ομάδα ${membership.tenant.name} με ρόλο «${role === "manager" ? "Διαχειριστής" : "Μέλος"}». Αποδεχτείτε ή απορρίψτε την πρόσκληση στη σελίδα της ομάδας.`,
            en: `You've been invited to join ${membership.tenant.name} as a ${role}. Accept or decline on the team page.`,
        },
        relatedObjectType: "team",
        relatedObjectId: membership.tenantId,
    })

    return newMembership
}

export async function acceptTeamInvite(userId: string) {
    const membership = await db.tenantMembership.findFirst({
        where: { userId, status: "invited" },
        include: { tenant: true },
    })
    if (!membership) {
        throw new Error("No pending invite found")
    }

    // The agency invited an ADDRESS. A manager's seat opens the team's whole
    // customer book, so whoever takes it must have proven that inbox, as an
    // advisor's customer must (acceptAdvisorRelationship).
    const invitee = await db.user.findUnique({ where: { id: userId }, select: { emailVerified: true } })
    if (!invitee?.emailVerified) throw new Error("EMAIL_NOT_VERIFIED")

    await db.tenantMembership.update({
        where: { id: membership.id },
        data: {
            status: "active",
            joinedAt: new Date(),
        },
    })

    // Notify the inviter
    if (membership.invitedBy) {
        const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } })
        await sendNotification({
            userId: membership.invitedBy,
            eventType: "team_invite_accepted",
            title: { el: "Η πρόσκληση έγινε δεκτή", en: "Team invite accepted" },
            message: {
                el: `Ο χρήστης ${user?.name || "ένας χρήστης"} εντάχθηκε στην ομάδα ${membership.tenant.name}`,
                en: `${user?.name || "A user"} has joined ${membership.tenant.name}`,
            },
            relatedObjectType: "team",
            relatedObjectId: membership.tenantId,
        })
    }

    return { success: true }
}

/** The invitation waiting for this advisor, if any. */
export async function getPendingTeamInvite(userId: string): Promise<{ tenantName: string; role: TeamRole; invitedByName: string | null } | null> {
    const membership = await db.tenantMembership.findFirst({
        where: { userId, status: "invited" },
        include: { tenant: { select: { name: true } } },
    })
    if (!membership) return null
    const inviter = membership.invitedBy
        ? await db.user.findUnique({ where: { id: membership.invitedBy }, select: { name: true } })
        : null
    return { tenantName: membership.tenant.name, role: membership.role as TeamRole, invitedByName: displayPersonName(inviter?.name) || null }
}

export async function declineTeamInvite(userId: string) {
    const { count } = await db.tenantMembership.deleteMany({ where: { userId, status: "invited" } })
    if (count === 0) throw new Error("No pending invite found")
    return { success: true }
}

export async function removeTeamMember(requesterUserId: string, memberUserId: string) {
    const requesterMembership = await getUserTenantMembership(requesterUserId)
    if (!requesterMembership) throw new Error("You are not in a team")

    if (requesterUserId === memberUserId) {
        throw new Error("Use leaveTeam to leave your own team")
    }

    const targetMembership = await db.tenantMembership.findFirst({
        where: { tenantId: requesterMembership.tenantId, userId: memberUserId },
    })
    if (!targetMembership) throw new Error("User is not in your team")

    // Permission checks
    if (requesterMembership.role === "member") {
        throw new Error("Members cannot remove other members")
    }
    if (targetMembership.role === "owner") {
        throw new Error("Cannot remove the team owner")
    }
    if (requesterMembership.role === "manager" && targetMembership.role === "manager") {
        throw new Error("Managers cannot remove other managers")
    }

    await db.tenantMembership.delete({ where: { id: targetMembership.id } })

    return { success: true }
}

export async function updateMemberRole(
    requesterUserId: string,
    memberUserId: string,
    newRole: TeamRole
) {
    if (newRole === "owner") throw new Error("Cannot assign owner role")

    const requesterMembership = await getUserTenantMembership(requesterUserId)
    if (!requesterMembership || requesterMembership.role !== "owner") {
        throw new Error("Only the owner can change roles")
    }

    const targetMembership = await db.tenantMembership.findFirst({
        where: { tenantId: requesterMembership.tenantId, userId: memberUserId },
    })
    if (!targetMembership) throw new Error("User is not in your team")
    if (targetMembership.role === "owner") throw new Error("Cannot change owner role")

    await db.tenantMembership.update({
        where: { id: targetMembership.id },
        data: { role: newRole },
    })

    return { success: true }
}

export async function leaveTeam(userId: string) {
    const membership = await getUserTenantMembership(userId)
    if (!membership) throw new Error("You are not in a team")
    if (membership.role === "owner") {
        throw new Error("Owner cannot leave the agency. Contact support to transfer ownership or close the agency.")
    }

    await db.tenantMembership.delete({ where: { id: membership.id } })
    return { success: true }
}

// ────────────────────────────────────────────────
// Customer assignment / transfer
// ────────────────────────────────────────────────

/** The clients one advisor holds, for the owner or manager who may move them. */
export async function getMemberClients(requesterUserId: string, memberUserId: string) {
    const requester = await getUserTenantMembership(requesterUserId)
    if (requester?.role !== "owner" && requester?.role !== "manager") {
        throw new Error("Only owners and managers can transfer customers")
    }
    if (!(await getTeamMemberIds(requesterUserId)).includes(memberUserId)) {
        throw new Error("Customer does not belong to your team")
    }

    const relationships = await db.customerRelationship.findMany({
        where: liveAgentRelationshipsWhere(memberUserId),
        select: {
            id: true,
            agentUserId: true,
            status: true,
            activationStatus: true,
            policyholderUserId: true,
            customer: { select: { name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } },
        },
    })
    // The identity rule is judged for the advisor who holds the client, as in the pipeline.
    const visible = await getVisiblePolicyCountsByOwner(memberUserId, relationships.map((r) => r.policyholderUserId))
    return relationships
        .map((r) => ({ id: r.id, name: presentCustomerIdentity(r, r.customer, visible.get(r.policyholderUserId) ?? 0).name }))
        .sort((a, b) => a.name.localeCompare(b.name, "el"))
}

export async function transferCustomer(
    requesterUserId: string,
    relationshipId: string,
    newAgentUserId: string
) {
    const requesterMembership = await getUserTenantMembership(requesterUserId)
    if (!requesterMembership) throw new Error("You are not in a team")

    // Only owner/manager can transfer
    if (requesterMembership.role !== "owner" && requesterMembership.role !== "manager") {
        throw new Error("Only owners and managers can transfer customers")
    }

    // Verify new agent is in the same team
    const targetMembership = await db.tenantMembership.findFirst({
        where: { tenantId: requesterMembership.tenantId, userId: newAgentUserId, status: "active" },
    })
    if (!targetMembership) throw new Error("Target agent is not in your team")

    // Get the relationship
    const relationship = await db.customerRelationship.findUnique({
        where: { id: relationshipId },
        include: { customer: { select: { name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } } },
    })
    if (!relationship) throw new Error("Relationship not found")

    // Verify the relationship belongs to a team member
    const teamMemberIds = await getTeamMemberIds(requesterUserId)
    if (!teamMemberIds.includes(relationship.agentUserId)) {
        throw new Error("Customer does not belong to your team")
    }

    // Moving an ended relationship would hand its history to someone new.
    if (relationshipEnded(relationship.status)) throw new Error("Relationship not found")

    const previousAgent = relationship.agentUserId
    if (previousAgent === newAgentUserId) throw new Error("INVALID_INPUT")

    // One row per advisor and client, ended ones included: the move would break on it.
    const existing = await db.customerRelationship.findFirst({
        where: { agentUserId: newAgentUserId, policyholderUserId: relationship.policyholderUserId },
        select: { id: true },
    })
    if (existing) throw new Error("ALREADY_THEIR_CLIENT")

    const { limits } = await resolveAgentEntitlements(newAgentUserId)
    if (limits.maxCustomers !== null) {
        const held = await db.customerRelationship.count({ where: liveAgentRelationshipsWhere(newAgentUserId) })
        if (held >= limits.maxCustomers) throw new Error("ADVISOR_FULL")
    }

    // Reassignment ends the previous agent's relationship to this customer, so it
    // must end their access too — the same rule terminateRelationship enforces.
    // Without the revoke below, every policy that agent ever added for the customer
    // keeps its auto-minted `manage` grant (agent/actions.ts createPolicyForCustomer),
    // and computePolicyAccess reads grantLevel WITHOUT consulting the relationship.
    // The old agent would keep read/write/delete on that book of business forever.
    // Atomic with the reassignment: a partial apply here is an access leak.
    await db.$transaction([
        db.customerRelationship.update({
            // Still theirs at the moment of the write: two managers can press at once.
            where: { id: relationshipId, agentUserId: previousAgent },
            data: { agentUserId: newAgentUserId },
        }),
        db.accessGrant.updateMany({
            where: {
                status: "active",
                OR: [
                    { granterUserId: relationship.policyholderUserId, granteeUserId: previousAgent },
                    { granterUserId: previousAgent, granteeUserId: relationship.policyholderUserId },
                ],
            },
            data: { status: "revoked", revokedAt: new Date() },
        }),
        // The previous advisor also loses any health snapshot the customer
        // shared with them (prevention brief P2) — the new advisor gets none.
        db.healthShare.updateMany({
            where: { userId: relationship.policyholderUserId, agentUserId: previousAgent, status: "active" },
            data: { status: "revoked", snapshot: Prisma.DbNull, revokedAt: new Date() },
        }),
        // A participant row opens a conversation on its own, whoever the
        // relationship now belongs to.
        db.collaborationParticipant.deleteMany({
            where: { userId: previousAgent, thread: { relationshipId } },
        }),
        db.opportunity.updateMany({
            where: {
                relationshipId,
                ownerAgentUserId: previousAgent,
                status: { in: ["open", "contacted", "quoted"] },
            },
            data: { ownerAgentUserId: newAgentUserId },
        }),
        db.activityLog.create({
            data: {
                adminUserId: requesterUserId,
                adminEmail: "security",
                actionType: "CUSTOMER_TRANSFERRED",
                description: `Relationship ${relationshipId} transferred; prior agent access revoked`,
                metadata: { relationshipId, previousAgent, newAgentUserId },
            },
        }),
    ])

    // The name only where the previous advisor could see it; otherwise the
    // address an advisor typed (lib/agent-consent).
    const { name: customerName } = presentCustomerIdentity(relationship, relationship.customer, 0)

    // Notify new agent
    await sendNotification({
        userId: newAgentUserId,
        eventType: "customer_transferred",
        title: { el: "Πελάτης μεταφέρθηκε σε εσάς", en: "Customer transferred to you" },
        message: {
            el: `Αναλάβατε: ${customerName}. Βλέπετε όσα ασφαλιστήρια σας κοινοποιεί.`,
            en: `${customerName} has been transferred to you. You see the policies they share with you.`,
        },
    })

    // Notify previous agent
    await sendNotification({
        userId: previousAgent,
        eventType: "customer_transferred",
        title: { el: "Μεταφορά πελάτη", en: "Customer transferred" },
        message: {
            el: `Ο πελάτης ${customerName} μεταφέρθηκε σε άλλον σύμβουλο`,
            en: `${customerName} has been transferred to another agent`,
        },
    })

    // Notify the CUSTOMER. Both agents were told; the person whose policies
    // just became visible to a different human was not — although the registry
    // has always listed `owner` among this event's recipients, and
    // `advisor_assigned` is transactional precisely because "another person
    // gains sight of your policies" is a fact you are entitled to know
    // (PW-BRIDGE-01 I-07). Best-effort, after the transfer has committed.
    try {
        const newAgent = await db.user.findUnique({
            where: { id: newAgentUserId },
            select: { name: true },
        })
        const newAgentName = displayPersonName(newAgent?.name)
        await sendNotification({
            userId: relationship.policyholderUserId,
            eventType: "customer_transferred",
            title: { el: "Αλλαγή συμβούλου", en: "Your advisor has changed" },
            message: {
                el: `Η συνεργασία σας μεταφέρθηκε ${newAgentName ? `στον σύμβουλο ${newAgentName}` : "σε νέο σύμβουλο"}. Ο προηγούμενος δεν βλέπει πια τα ασφαλιστήριά σας. Ο νέος βλέπει μόνο όσα του κοινοποιήσετε εσείς.`,
                en: `Your relationship was moved to ${newAgentName || "a new advisor"}. Your previous advisor no longer sees your policies. The new one sees only what you share with them.`,
            },
            dedupeKey: `customer_transferred:${relationshipId}:${newAgentUserId}`,
        })
    } catch (e) {
        logger("error", "Customer-transferred notification to the customer failed", {
            relationshipId,
            error: e instanceof Error ? e.message : String(e),
        })
    }

    return { success: true }
}

// ────────────────────────────────────────────────
// Team overview / dashboard data
// ────────────────────────────────────────────────

export async function getTeamOverview(userId: string): Promise<TeamOverview | null> {
    const membership = await getUserTenantMembership(userId)
    if (!membership) return null

    const members = await db.tenantMembership.findMany({
        where: { tenantId: membership.tenantId },
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    image: true,
                },
            },
        },
        orderBy: [
            { role: "asc" }, // owner first
            { joinedAt: "asc" },
        ],
    })

    // Per-member REVENUE is manager/owner-only — the pipeline view already
    // gates it, but this overview served every plain member each colleague's
    // pipeline and won totals. Members keep their own numbers; peers show 0.
    const viewerSeesRevenue = membership.role === "owner" || membership.role === "manager"

    // Gather per-member stats in parallel
    const memberStats = await Promise.all(
        members.map(async (m) => {
            const [customerCount, opportunities] = await Promise.all([
                db.customerRelationship.count({
                    where: liveAgentRelationshipsWhere(m.userId),
                }),
                db.opportunity.findMany({
                    where: { ownerAgentUserId: m.userId },
                    select: { status: true, estimatedPremium: true, wonPremium: true },
                }),
            ])

            const pipelineValue = opportunities
                .filter((o) => ["open", "contacted", "quoted"].includes(o.status))
                .reduce((sum, o) => sum + Number(o.estimatedPremium || 0), 0)

            const wonValue = opportunities
                .filter((o) => o.status === "won")
                .reduce((sum, o) => sum + Number(o.wonPremium || o.estimatedPremium || 0), 0)

            return {
                id: m.id,
                userId: m.userId,
                name: m.user.name || addressAsName(m.user.email),
                email: m.user.email,
                role: m.role as TeamRole,
                status: m.status as "active" | "suspended" | "invited",
                photoUrl: m.user.image || undefined,
                joinedAt: m.joinedAt?.toISOString() || null,
                customerCount,
                revenueVisible: viewerSeesRevenue || m.userId === userId,
                pipelineValue: viewerSeesRevenue || m.userId === userId ? pipelineValue : 0,
                wonValue: viewerSeesRevenue || m.userId === userId ? wonValue : 0,
            }
        })
    )

    const activeMembers = memberStats.filter((m) => m.status === "active")
    const totalCustomers = activeMembers.reduce((s, m) => s + m.customerCount, 0)
    // Totals come from the MASKED values: unmasked totals let a two-member
    // team's plain member derive the colleague's exact revenue (total − own).
    // Managers see true totals (masked == raw for them); members see the sum
    // of what they are allowed to see.
    const totalPipeline = activeMembers.reduce((s, m) => s + m.pipelineValue, 0)
    const totalWon = activeMembers.reduce((s, m) => s + m.wonValue, 0)

    return {
        tenantId: membership.tenantId,
        tenantName: membership.tenant.name,
        viewerRole: membership.role as TeamRole,
        revenueScope: viewerSeesRevenue ? "team" : "own",
        members: memberStats,
        stats: {
            totalMembers: members.length,
            activeMembers: activeMembers.length,
            totalCustomers,
            totalPipeline,
            totalWon,
        },
    }
}
