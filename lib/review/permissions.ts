import { hasAnyRole } from "@/lib/api-auth"
import { db } from "@/lib/db"
import { resolvePolicyAdvisors } from "@/lib/agent-visibility"
import { isAgentVerified } from "@/lib/agent/verification"
import { rights, selectEntry } from "./service"
import { allows, recordSchema } from "./rules"

export async function targets(owner: string, policyId: string, kind: "calendar" | "packet") {
    const policy = await db.policy.findFirst({
        where: { id: policyId, ownerUserId: owner, status: { notIn: ["deleted", "analyzing"] } },
        select: { id: true, ownerUserId: true, createdByUserId: true, privateToOwner: true },
    })
    if (!policy) return []
    if (kind === "calendar") {
        if (policy.privateToOwner) return []
        return calendarRecipients(owner)
    }
    const advisors = await resolvePolicyAdvisors(policy)
    const grants = await db.accessGrant.findMany({
        where: { granterUserId: owner, scope: "policy:" + policyId, status: "active" },
        select: { id: true, granteeUserId: true, grantedAt: true },
    })
    const users = await db.user.findMany({
        where: { id: { in: advisors.filter((a) => a.relationshipStatus === "active").map((a) => a.agentUserId) } },
        select: {
            id: true,
            name: true,
            email: true,
            roles: true,
            agentProfile: { select: { verificationStatus: true } },
        },
    })
    return users
        .filter((u) => hasAnyRole(u.roles, ["agent"]) && isAgentVerified(u.agentProfile?.verificationStatus))
        .map((u) => ({
            grant:
                advisors.find((a) => a.agentUserId === u.id)!.relationshipId +
                "-" +
                (grants.find((g) => g.granteeUserId === u.id)?.id ?? "creator"),
            id: u.id,
            label: u.name || u.email,
        }))
}

// A packet is the chosen content only. Never return an owner's wallet or health log.
export async function received(recipientId: string, kind: "calendar" | "packet", id?: string) {
    const rows = await db.reviewEntry.findMany({
        where: { recipientId, kind, id },
        select: { ...selectEntry, userId: true, user: { select: { name: true } } },
        orderBy: { updatedAt: "desc" },
    })
    const visible = []
    // Scope these lookups to this read. Re-evaluate on every reply or download.
    const checks = new Map<string, boolean>()
    const audiences = new Map<string, Awaited<ReturnType<typeof targets>>>()
    for (const row of rows) {
        const parsed = recordSchema.safeParse(row.details)
        if (!parsed.success || parsed.data.kind !== kind || !row.policyId) continue
        if (!checks.has(row.userId)) checks.set(row.userId, allows(await rights(row.userId), kind))
        if (!checks.get(row.userId)) continue
        const key = row.userId + "|" + row.policyId
        const options = audiences.get(key) ?? (await targets(row.userId, row.policyId, kind))
        audiences.set(key, options)
        if (!options.some((o) => o.id === recipientId && row.key.startsWith(o.grant + "|"))) continue
        visible.push({
            hasFile: !!row.details && typeof row.details === "object" && "file" in row.details,
            id: row.id,
            owner: row.user.name,
            details:
                parsed.data.kind === "calendar"
                    ? {
                          kind: parsed.data.kind,
                          title: parsed.data.title,
                          date: parsed.data.date,
                          done: parsed.data.done,
                      }
                    : parsed.data,
            updatedAt: row.updatedAt,
        })
    }
    return visible
}

export async function calendarRecipients(owner: string) {
    const memberships = await db.walletMembership.findMany({
        where: { walletOwnerUserId: owner, status: "active" },
        select: { id: true, acceptedAt: true, member: { select: { id: true, name: true, email: true } } },
    })
    const calendarGrants = await db.reviewEntry.findMany({
        where: { userId: owner, kind: "calendarAccess", recipientId: { not: null } },
        select: { id: true, recipient: { select: { id: true, name: true, email: true } } },
    })
    return [
        ...calendarGrants.flatMap((g) =>
            g.recipient
                ? [
                      {
                          grant: g.id,
                          id: g.recipient.id,
                          label: g.recipient.name || g.recipient.email,
                      },
                  ]
                : [],
        ),
        ...memberships.map((m) => ({
            grant: m.id + "-" + m.acceptedAt.getTime(),
            id: m.member.id,
            label: m.member.name || m.member.email,
        })),
    ]
}
