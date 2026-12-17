import { beforeEach, describe, expect, it, vi } from "vitest"
import { acceptFamilyInvitation, cancelFamilyInvitation, endWalletAccess, familyInviteForDelivery } from "@/lib/invites/family-invites"

const tx = vi.hoisted(() => ({
    $queryRaw: vi.fn(),
    invite: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    walletMembership: { findFirst: vi.fn(), updateMany: vi.fn(), upsert: vi.fn() },
    user: { findUnique: vi.fn() },
}))
vi.mock("@/lib/db", () => ({
    db: { $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) },
}))

const email = "test-member@example.com"
const pending = {
    inviterUserId: "owner", inviteeEmail: { equals: email, mode: "insensitive" },
    inviteType: "family", consumedAt: null, expiresAt: { gt: expect.any(Date) },
}
beforeEach(() => {
    vi.resetAllMocks()
    tx.user.findUnique.mockResolvedValue({ email })
    tx.invite.updateMany.mockResolvedValue({ count: 1 })
})

describe("family wallet invitation lifecycle", () => {
    it("resends the current invitation without creating a second link", async () => {
        tx.invite.findFirst.mockResolvedValue({ token: "same" })
        expect(await familyInviteForDelivery("owner", email)).toEqual({ token: "same" })
        expect(tx.$queryRaw).toHaveBeenCalledOnce()
        expect(tx.invite.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: pending }))
        expect(tx.invite.create).not.toHaveBeenCalled()
    })

    it("never creates a new invite for an active membership", async () => {
        tx.walletMembership.findFirst.mockResolvedValue({ id: "membership" })
        expect(await familyInviteForDelivery("owner", email)).toBeNull()
        expect(tx.invite.create).not.toHaveBeenCalled()
    })

    it("expires all pending duplicates of a cancelled recipient without touching other people", async () => {
        tx.invite.findFirst.mockResolvedValue({ inviteeEmail: email })
        expect(await cancelFamilyInvitation("owner", "i1")).toBe(true)
        expect(tx.invite.updateMany).toHaveBeenCalledWith({ where: pending, data: { expiresAt: expect.any(Date) } })
    })

    it("never grants access after losing a race with cancellation", async () => {
        tx.invite.updateMany.mockResolvedValue({ count: 0 })
        expect(await acceptFamilyInvitation("i1", "owner", "member")).toBe(false)
        expect(tx.walletMembership.upsert).not.toHaveBeenCalled()
    })

    it("binds acceptance to the active invite, owner and current recipient", async () => {
        expect(await acceptFamilyInvitation("i1", "owner", "member")).toBe(true)
        expect(tx.invite.updateMany).toHaveBeenNthCalledWith(1, {
            where: { ...pending, id: "i1" }, data: { consumedAt: expect.any(Date), inviteeUserId: "member" },
        })
        expect(tx.invite.updateMany).toHaveBeenNthCalledWith(2, { where: pending, data: { expiresAt: expect.any(Date) } })
        expect(tx.walletMembership.upsert).toHaveBeenCalledOnce()
    })

    it("closing access also retires unused links for the member", async () => {
        tx.walletMembership.updateMany.mockResolvedValue({ count: 1 })
        expect(await endWalletAccess("access", "owner", "member")).toBe(true)
        expect(tx.invite.updateMany).toHaveBeenCalledWith({ where: pending, data: { expiresAt: expect.any(Date) } })
    })
})
