import { describe, it, expect, vi, beforeEach } from 'vitest'

// --- Mocks for every side-effecting module that actions.ts pulls in ---

const mockGetAuthenticatedUserOrNull = vi.fn()
vi.mock('@/lib/auth-helpers', () => ({
    getAuthenticatedUserOrNull: (...args: unknown[]) => mockGetAuthenticatedUserOrNull(...args),
    getAuthenticatedUser: vi.fn(),
}))

vi.mock('@/lib/db', () => {
    const db: Record<string, any> = {
        policy: { findUnique: vi.fn() },
        user: { findUnique: vi.fn() },
        accessGrant: { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), findFirst: vi.fn() },
        invite: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        customerRelationship: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
        notificationEvent: { create: vi.fn() },
        activityLog: { create: vi.fn() },
    }
    // The grant and the relationship commit together (PW-BRIDGE-01 I-03), so the
    // mock has to offer the interactive form. It hands the callback THIS client,
    // which is what makes the assertions below still see the same spies.
    db.$transaction = vi.fn(async (arg: unknown) =>
        typeof arg === 'function' ? await (arg as (tx: unknown) => unknown)(db) : arg
    )
    return { db }
})

vi.mock('@/lib/supabase/server', () => ({
    createClient: vi.fn(() => ({ auth: { getUser: vi.fn() } })),
}))

vi.mock('@/lib/email/invite-emails', () => ({
    sendPolicyInviteEmail: vi.fn(),
    sendPolicySharedAccessEmail: vi.fn(),
}))

vi.mock('@/lib/services/collaboration.service', () => ({
    collaborationService: { ensureAutomationThread: vi.fn() },
}))

const mockRateLimit = vi.hoisted(() => vi.fn())
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mockRateLimit }))

vi.mock('@/lib/logger', () => ({ logger: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ emit: vi.fn(), emitToMany: vi.fn() }))
vi.mock('@/lib/events/publishers', () => ({ publishAdvisorLinked: vi.fn() }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn((fn: () => unknown) => fn?.()) }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

// Heavy service modules that are imported at the top of actions.ts but unused by
// sharePolicy — stub them so importing the module never hits real side effects.
vi.mock('@/lib/storage', () => ({ uploadFile: vi.fn(), deleteFile: vi.fn() }))
vi.mock('@/lib/services/ai', () => ({ getAIService: vi.fn() }))
vi.mock('@/lib/services/gap-analysis.service', () => ({ GapAnalysisService: vi.fn() }))
vi.mock('@/lib/services/gap-engine', () => ({ refreshProtectionScore: vi.fn() }))
vi.mock('@/lib/services/policy.service', () => ({ PolicyService: vi.fn() }))
vi.mock('@/lib/services/analysis/policy-analysis-orchestrator.service', () => ({
    PolicyAnalysisOrchestratorService: vi.fn(),
}))
vi.mock('@/lib/token-tracking', () => ({ canUserUseTokens: vi.fn() }))
vi.mock('@/lib/subscription-limits', () => ({
    canUserAddPolicy: vi.fn(),
    canUserUseFeature: vi.fn(),
    getUpgradeMessage: vi.fn(),
    getUserSubscription: vi.fn(),
    SUBSCRIPTION_LIMITS: {},
}))
vi.mock('@/lib/subscription-entitlements', () => ({ resolveUserEntitlements: vi.fn() }))
vi.mock('@google/generative-ai', () => ({ GoogleGenerativeAI: vi.fn() }))

import { resolveUserEntitlements } from '@/lib/subscription-entitlements'
import { cancelShareInvite, sharePolicy, revokeShare, getPolicyShares } from '@/app/(protected)/wallet/actions'
import { db } from '@/lib/db'
import { emit } from '@/lib/notifications/dispatch'
import { sendPolicyInviteEmail } from '@/lib/email/invite-emails'

const OWNER_ID = 'owner-1'
const AGENT_EMAIL = 'agent@example.com'

/** Closing every unanswered link this owner sent this address for policy-1, and no other. */
const openLinksTo = (inviteeEmail: string) => ({
    where: {
        inviterUserId: OWNER_ID, inviteeEmail, inviteType: 'share', scope: 'policy:policy-1',
        consumedAt: null, expiresAt: { gt: expect.any(Date) },
    },
    data: { expiresAt: expect.any(Date) },
})

describe('sharePolicy ownership gate', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetAuthenticatedUserOrNull.mockResolvedValue({
            dbUser: {
                id: OWNER_ID,
                email: 'owner@example.com',
                name: 'Owner',
                preferredLanguage: 'en',
            },
        })
    })

    beforeEach(() => {
        vi.mocked(resolveUserEntitlements).mockResolvedValue({ limits: { agentCollaboration: true } } as any)
        mockRateLimit.mockResolvedValue({ success: true })
    })

    it.each([
        ['invalid', 'view', 'INVALID_EMAIL'],
        [' OWNER@example.com ', 'view', 'SELF_SHARE'],
        [AGENT_EMAIL, 'manage', 'INVALID_PERMISSION'],
    ])('refuses recipient %s with permission %s before delivery', async (recipient, permission, error) => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID } as any)
        expect(await sharePolicy('policy-1', recipient, permission as 'view')).toEqual({ error })
        expect(db.user.findUnique).not.toHaveBeenCalled()
        expect(db.invite.create).not.toHaveBeenCalled()
    })

    it('checks collaboration eligibility before granting any new access', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID } as any)
        vi.mocked(resolveUserEntitlements).mockResolvedValue({ limits: { agentCollaboration: false } } as any)
        expect(await sharePolicy('policy-1', AGENT_EMAIL)).toEqual({ error: 'UPGRADE_REQUIRED' })
        expect(db.accessGrant.create).not.toHaveBeenCalled()
        expect(db.invite.create).not.toHaveBeenCalled()
    })

    it('labels legacy grants by the strongest permission enforced by the access service', async () => {
        vi.mocked(db.accessGrant.findMany).mockResolvedValue(['view,edit', 'edit,manage', 'read'].map(permissions => ({
            permissions, grantee: { email: AGENT_EMAIL },
        })) as any)
        expect((await getPolicyShares('policy-1')).map(grant => grant.permissions)).toEqual(['edit', 'manage', 'view'])
    })

    it('lets the owner share their own policy', async () => {
        // Ownership gate + later detail lookups all read from the same findUnique mock.
        vi.mocked(db.policy.findUnique).mockResolvedValue({
            ownerUserId: OWNER_ID,
            policyNumber: 'PN-1',
            insurerName: 'Test Insurer',
            lineOfBusiness: 'motor',
        } as any)
        vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'agent-1', email: AGENT_EMAIL, emailVerified: new Date() } as any)
        // Existing relationship so we skip the create branch.
        vi.mocked(db.customerRelationship.findUnique).mockResolvedValue({ id: 'rel-1' } as any)

        const result = await sharePolicy('policy-1', AGENT_EMAIL, 'view')

        expect(result).toEqual({ success: true })
        expect(db.accessGrant.create).toHaveBeenCalledTimes(1)
        expect(db.accessGrant.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    granterUserId: OWNER_ID,
                    granteeUserId: 'agent-1',
                    scope: 'policy:policy-1',
                }),
            })
        )
    })

    // Phase 0.3 (spec-v2 audit 2026-09-23): AccessGrant has no uniqueness
    // constraint, and computePolicyAccess reads a grant ALONE.
    it('re-sharing to the same advisor updates the existing grant instead of adding a second row', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID, policyNumber: 'P-1', insurerName: 'X', lineOfBusiness: 'motor' } as any)
        vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'agent-1', email: AGENT_EMAIL, emailVerified: new Date() } as any)
        vi.mocked(db.customerRelationship.findUnique).mockResolvedValue({ id: 'rel-1', status: 'active' } as any)
        vi.mocked(db.accessGrant.findFirst).mockResolvedValue({ id: 'grant-1' } as any)

        await sharePolicy('policy-1', AGENT_EMAIL, 'edit')

        expect(db.accessGrant.create).not.toHaveBeenCalled()
        expect(db.accessGrant.update).toHaveBeenCalledWith({ where: { id: 'grant-1' }, data: { permissions: 'edit' } })
        // The link sent before they proved their address dies here, or it would outlive a withdrawal.
        expect(db.invite.updateMany).toHaveBeenCalledWith(openLinksTo(AGENT_EMAIL))
    })

    it('sharing to an advisor whose relationship ended revives the relationship with the grant', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID, policyNumber: 'P-1', insurerName: 'X', lineOfBusiness: 'motor' } as any)
        vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'agent-1', email: AGENT_EMAIL, emailVerified: new Date() } as any)
        vi.mocked(db.customerRelationship.findUnique).mockResolvedValue({ id: 'rel-1', status: 'terminated' } as any)
        vi.mocked(db.customerRelationship.update).mockResolvedValue({ id: 'rel-1' } as any)
        vi.mocked(db.accessGrant.findFirst).mockResolvedValue(null as any)

        await sharePolicy('policy-1', AGENT_EMAIL, 'view')

        expect(db.accessGrant.create).toHaveBeenCalledTimes(1)
        expect(db.customerRelationship.create).not.toHaveBeenCalled()
        expect(db.customerRelationship.update).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: 'rel-1' }, data: { status: 'active', activationStatus: 'active' } })
        )
    })

    // Security scan 2026-12-22: registering an address takes no proof of its
    // inbox, so an active grant to whoever holds the row was a grant to anyone
    // who had typed the advisor's address first.
    describe('an account whose inbox nobody has proven', () => {
        beforeEach(() => {
            vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID, policyNumber: 'P-1', insurerName: 'X', lineOfBusiness: 'motor' } as any)
            vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'squatter-1', email: AGENT_EMAIL, emailVerified: null } as any)
            vi.mocked(db.invite.findFirst).mockResolvedValue(null as any)
            vi.mocked(db.invite.create).mockResolvedValue({ token: 'tok-1' } as any)
            vi.mocked(db.invite.update).mockResolvedValue({ token: 'tok-1' } as any)
            vi.mocked(sendPolicyInviteEmail).mockResolvedValue({ success: true } as any)
        })

        it('gets no access, no relationship and no notice; the invitation goes to the inbox', async () => {
            const result = await sharePolicy('policy-1', AGENT_EMAIL, 'edit')

            expect(result).toMatchObject({ success: true, emailDelivered: true })
            expect(db.accessGrant.create).not.toHaveBeenCalled()
            expect(db.accessGrant.update).not.toHaveBeenCalled()
            expect(db.customerRelationship.create).not.toHaveBeenCalled()
            expect(db.customerRelationship.update).not.toHaveBeenCalled()
            expect(emit).not.toHaveBeenCalled()
            // The recipient's notice must not claim an advisor handed us their details.
            expect(sendPolicyInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ to: AGENT_EMAIL, token: 'tok-1', fromAdvisor: false }))
            expect(db.invite.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({ inviteeEmail: AGENT_EMAIL, scope: 'policy:policy-1', requestedPermissions: 'edit' }),
            }))
        })

        it('looks the same to the sharer as an address nobody has registered', async () => {
            const unproven = await sharePolicy('policy-1', AGENT_EMAIL, 'view')
            vi.mocked(db.user.findUnique).mockResolvedValue(null as any)
            expect(await sharePolicy('policy-1', AGENT_EMAIL, 'view')).toEqual(unproven)
        })

        it('a repeat share renews the open invitation instead of leaving two live links', async () => {
            vi.mocked(db.invite.findFirst).mockResolvedValue({ id: 'inv-1' } as any)

            await sharePolicy('policy-1', AGENT_EMAIL, 'view')

            expect(db.invite.create).not.toHaveBeenCalled()
            expect(db.invite.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'inv-1' },
                data: { requestedPermissions: 'view', expiresAt: expect.any(Date) },
            }))
        })
    })

    it('stops sending once the hourly allowance is spent', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: OWNER_ID } as any)
        mockRateLimit.mockResolvedValue({ success: false })

        expect(await sharePolicy('policy-1', AGENT_EMAIL, 'view')).toEqual({ error: 'RATE_LIMITED' })
        expect(db.user.findUnique).not.toHaveBeenCalled()
        expect(db.invite.create).not.toHaveBeenCalled()
    })

    it('rejects a non-owner and creates no grant or invite', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue({ ownerUserId: 'someone-else' } as any)

        const result = await sharePolicy('policy-1', AGENT_EMAIL, 'view')

        expect(result).toEqual({ error: 'You do not have permission to share this policy' })
        expect(db.accessGrant.create).not.toHaveBeenCalled()
        expect(db.invite.create).not.toHaveBeenCalled()
        // Should bail before even looking up the agent.
        expect(db.user.findUnique).not.toHaveBeenCalled()
    })

    it('rejects an unknown policy id', async () => {
        vi.mocked(db.policy.findUnique).mockResolvedValue(null as any)

        const result = await sharePolicy('missing', AGENT_EMAIL, 'view')

        expect(result).toEqual({ error: 'Policy not found' })
        expect(db.accessGrant.create).not.toHaveBeenCalled()
        expect(db.invite.create).not.toHaveBeenCalled()
    })
})

describe('revokeShare — the shared-access ledger revoke', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetAuthenticatedUserOrNull.mockResolvedValue({ dbUser: { id: OWNER_ID } })
        vi.mocked(db.accessGrant.update).mockResolvedValue({} as any)
    })

    it('soft-revokes the grant, scoped to the caller as granter', async () => {
        const res = await revokeShare('grant-1')

        expect(res).toEqual({ success: true })
        expect(db.accessGrant.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'grant-1', granterUserId: OWNER_ID },
                data: expect.objectContaining({ status: 'revoked' }),
            })
        )
        // revokedAt is stamped
        expect(vi.mocked(db.accessGrant.update).mock.calls[0]![0].data.revokedAt).toBeInstanceOf(Date)
    })

    it('also closes an invitation still open to the same person, so the access cannot come back', async () => {
        vi.mocked(db.accessGrant.update).mockResolvedValue({ granteeUserId: 'agent-1', scope: 'policy:policy-1', grantee: { email: 'Agent@Example.com' } } as any)
        await revokeShare('grant-1')
        expect(db.invite.updateMany).toHaveBeenCalledWith(openLinksTo(AGENT_EMAIL))
    })

    it('rejects an unauthenticated caller without touching any grant', async () => {
        mockGetAuthenticatedUserOrNull.mockResolvedValue(null)

        const res = await revokeShare('grant-1')

        expect(res).toEqual({ error: 'Unauthorized' })
        expect(db.accessGrant.update).not.toHaveBeenCalled()
    })
})

describe('cancelShareInvite — an invitation nobody has answered', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetAuthenticatedUserOrNull.mockResolvedValue({ dbUser: { id: OWNER_ID } })
        vi.mocked(db.invite.updateMany).mockResolvedValue({ count: 1 })
    })

    it('ends the link at once, and only the caller\'s own', async () => {
        expect(await cancelShareInvite('inv-1')).toEqual({ success: true })
        const { where, data } = vi.mocked(db.invite.updateMany).mock.calls[0]![0]
        expect(where).toEqual({ id: 'inv-1', inviterUserId: OWNER_ID, inviteType: 'share', consumedAt: null })
        expect((data.expiresAt as Date).getTime()).toBeLessThanOrEqual(Date.now())
    })

    it('says so when there is nothing to cancel: someone else\'s, or already accepted', async () => {
        vi.mocked(db.invite.updateMany).mockResolvedValue({ count: 0 })
        expect(await cancelShareInvite('inv-1')).toEqual({ error: 'NOT_FOUND' })
    })

    it('refuses an anonymous caller and an id that is not a string', async () => {
        expect(await cancelShareInvite({ not: 'x' } as any)).toEqual({ error: 'NOT_FOUND' })
        mockGetAuthenticatedUserOrNull.mockResolvedValue(null)
        expect(await cancelShareInvite('inv-1')).toEqual({ error: 'Unauthorized' })
        expect(db.invite.updateMany).not.toHaveBeenCalled()
    })
})
