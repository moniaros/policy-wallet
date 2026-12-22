/** One owner's invitations to a policy that nobody has answered: each is a link that still works. */
export function openShareInvites(ownerUserId: string, policyId: string) {
    return {
        inviterUserId: ownerUserId,
        inviteType: "share",
        scope: `policy:${policyId}`,
        consumedAt: null,
        expiresAt: { gt: new Date() },
    }
}
