// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const findUnique = vi.hoisted(() => vi.fn())
vi.mock("@/lib/db", () => ({ db: { invite: { findUnique } } }))

import { describeInvite } from "@/lib/invites/describe-invite"

const invite = (over: object = {}) => ({
    inviteType: "share", relationshipType: null, consumedAt: null,
    expiresAt: new Date(Date.now() + 60_000), inviter: { name: "Μαρία Παππά" }, ...over,
})

describe("describeInvite", () => {
    beforeEach(() => vi.clearAllMocks())

    it.each([
        [{}, "policy"],
        [{ inviteType: "family" }, "family"],
        [{ inviteType: "signup", relationshipType: "client_agent" }, "advisor"],
        [{ inviteType: "signup", relationshipType: "agent_client" }, "client"],
    ])("%o is a %s invitation", async (over, kind) => {
        findUnique.mockResolvedValue(invite(over))
        expect(await describeInvite("tok")).toEqual({ kind, inviter: "Μαρία Παππά" })
    })

    it.each([
        ["used", invite({ consumedAt: new Date() })],
        ["expired or cancelled", invite({ expiresAt: new Date(0) })],
        ["of a kind nobody registers for", invite({ inviteType: "calendar" })],
        ["unknown", null],
    ])("says nothing about a link that is %s", async (_name, row) => {
        findUnique.mockResolvedValue(row)
        expect(await describeInvite("tok")).toBeNull()
    })

    it("reads the sender's name only: never their address, the policy, or who it was sent to", async () => {
        findUnique.mockResolvedValue(invite({ inviter: { name: null } }))
        expect((await describeInvite("tok"))?.inviter).toBeNull()
        const { select } = findUnique.mock.calls[0]![0]
        expect(select.inviter).toEqual({ select: { name: true } })
        expect(Object.keys(select)).not.toEqual(expect.arrayContaining(["inviteeEmail"]))
        expect(Object.keys(select)).not.toEqual(expect.arrayContaining(["scope"]))
    })

    it("does not look up a repeated or missing token", async () => {
        for (const token of [["a", "b"], "", undefined]) expect(await describeInvite(token)).toBeNull()
        expect(findUnique).not.toHaveBeenCalled()
    })
})
