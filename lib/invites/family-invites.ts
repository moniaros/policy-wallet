import { db } from "@/lib/db"
import type { Prisma } from "@prisma/client"
import { daysFromNow } from "@/lib/constants/time"

// Serialize invitations and membership changes for this wallet. In particular,
// a second tab must not issue a second live link during cancellation or joining.
function inWallet<T>(ownerId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return db.$transaction(async tx => {
        await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${ownerId} FOR UPDATE`
        return operation(tx)
    })
}

function pending(ownerId: string, email: string, now: Date) {
    return {
        inviterUserId: ownerId, inviteType: "family", consumedAt: null, expiresAt: { gt: now },
        inviteeEmail: { equals: email, mode: "insensitive" as const },
    }
}

/** Internal helper. Only the authenticated action can send this token. */
export function familyInviteForDelivery(ownerId: string, email: string) {
    return inWallet(ownerId, async tx => {
        const member = await tx.walletMembership.findFirst({
            where: { walletOwnerUserId: ownerId, member: { email }, status: "active" },
            select: { id: true },
        })
        if (member) return null
        const current = await tx.invite.findFirst({
            where: pending(ownerId, email, new Date()), orderBy: { createdAt: "desc" },
            select: { token: true },
        })
        if (current) return current
        return tx.invite.create({
            data: {
                inviterUserId: ownerId, inviteeEmail: email, token: crypto.randomUUID(),
                inviteType: "family", expiresAt: daysFromNow(14),
            },
            select: { token: true },
        })
    })
}

export function cancelFamilyInvitation(ownerId: string, id: string) {
    return inWallet(ownerId, async tx => {
        const now = new Date()
        const invite = await tx.invite.findFirst({
            where: { id, inviterUserId: ownerId, inviteType: "family", consumedAt: null, expiresAt: { gt: now } },
            select: { inviteeEmail: true },
        })
        if (!invite) return false
        // Cancel any earlier duplicate links addressed to the same person.
        const result = await tx.invite.updateMany({
            where: pending(ownerId, invite.inviteeEmail, now), data: { expiresAt: now },
        })
        return result.count > 0
    })
}

export function acceptFamilyInvitation(inviteId: string, ownerId: string, memberId: string) {
    if (ownerId === memberId) return false
    return inWallet(ownerId, async tx => {
        const member = await tx.user.findUnique({ where: { id: memberId }, select: { email: true } })
        if (!member?.email) return false
        const now = new Date()
        const where = pending(ownerId, member.email, now)
        const claimed = await tx.invite.updateMany({
            where: { ...where, id: inviteId }, data: { consumedAt: now, inviteeUserId: memberId },
        })
        if (claimed.count !== 1) return false
        await tx.invite.updateMany({ where, data: { expiresAt: now } })
        const pair = { walletOwnerUserId: ownerId, memberUserId: memberId }
        await tx.walletMembership.upsert({
            where: { walletOwnerUserId_memberUserId: pair },
            create: { ...pair, status: "active" },
            update: { status: "active", acceptedAt: now, endedAt: null },
        })
        return true
    })
}

export function endWalletAccess(id: string, ownerId: string, memberId: string) {
    return inWallet(ownerId, async tx => {
        const now = new Date()
        const changed = await tx.walletMembership.updateMany({
            where: { id, walletOwnerUserId: ownerId, memberUserId: memberId, status: "active" },
            data: { status: "ended", endedAt: now },
        })
        if (changed.count !== 1) return false
        const member = await tx.user.findUnique({ where: { id: memberId }, select: { email: true } })
        if (member?.email) await tx.invite.updateMany({ where: pending(ownerId, member.email, now), data: { expiresAt: now } })
        return true
    })
}

// Calendar consent never creates a wallet membership. No link, notification or policy data is sent with this invitation.
export const calendarOnly = "calendar"
export function requestCalendar(ownerId: string, email: string) {
    return inWallet(ownerId, async (tx) => {
        const owner = await tx.user.findUnique({
            where: { id: ownerId },
            select: { email: true, emailVerified: true },
        })
        if (!owner?.emailVerified || owner.email?.toLowerCase() === email) return false
        const where = { ...pending(ownerId, email, new Date()), inviteType: calendarOnly }
        if (await tx.invite.findFirst({ where, select: { id: true } })) return true
        await tx.invite.create({
            data: {
                inviterUserId: ownerId,
                inviteType: calendarOnly,
                inviteeEmail: email,
                token: crypto.randomUUID(),
                expiresAt: daysFromNow(14),
            },
        })
        return true
    })
}

export async function respondCalendar(id: string, userId: string, accept: boolean) {
    const invite = await db.invite.findFirst({
        where: { id, inviteType: calendarOnly },
        select: { inviterUserId: true },
    })
    if (!invite) return false
    const owner = invite.inviterUserId
    return inWallet(owner, async (tx) => {
        const now = new Date()
        const user = await tx.user.findUnique({
            where: { id: userId },
            select: { email: true, emailVerified: true },
        })
        if (userId !== owner && (!user?.emailVerified || !user.email)) return false
        const where = {
            id,
            inviterUserId: owner,
            inviteType: calendarOnly,
            consumedAt: null,
            expiresAt: { gt: now },
            ...(userId !== owner ? { inviteeEmail: { equals: user!.email!, mode: "insensitive" as const } } : {}),
        }
        if (!accept) return (await tx.invite.updateMany({ where, data: { expiresAt: now } })).count === 1
        if (owner === userId) return false
        const pair = { userId: owner, kind: "calendarAccess", key: userId }
        const changed = await tx.invite.updateMany({ where, data: { consumedAt: now, inviteeUserId: userId } })
        if (changed.count !== 1) return false
        // A separate grant keeps invite acceptance incapable of changing
        // existing wallet rights. Revocation and re-invitation rotate the grant id.
        await tx.reviewEntry.upsert({
            where: { userId_kind_key: pair },
            create: { ...pair, recipientId: userId, details: { kind: "calendarAccess" } },
            update: {},
        })
        return true
    })
}

export async function endCalendar(id: string, userId: string) {
    return db.$transaction(async (tx) => {
        const where = { id, kind: "calendarAccess", OR: [{ userId }, { recipientId: userId }] }
        const grant = await tx.reviewEntry.findFirst({ where, select: { userId: true, recipientId: true } })
        if (!grant?.recipientId) return false
        const changed = await tx.reviewEntry.deleteMany({ where })
        if (!changed.count) return false
        await tx.reviewEntry.updateMany({
            where: {
                kind: "calendar",
                userId: grant.userId,
                recipientId: grant.recipientId,
                key: { startsWith: id + "|" },
            },
            data: { recipientId: null },
        })
        return true
    })
}
