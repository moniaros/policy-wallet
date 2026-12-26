/**
 * The GDPR erasure engine (lib/services/gdpr-erasure.service.ts): external
 * systems first (Stripe → Supabase auth → storage), DB transaction last, so
 * any failure leaves the request retryable; and the DB pass must actually
 * cover the fields the audit found surviving (taxId, profile health fields,
 * export payload snapshots, payment methods, customer-authored content).
 * Audit: docs/audits/gdpr-deletion-erasure-2026-07.md
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const count = (n = 0) => ({ count: n })

const tx = {
    reviewEntry: { deleteMany: vi.fn(async (_a?: any) => count()), findMany: vi.fn(async (_a?: any): Promise<any[]> => []), update: vi.fn(async (_a?: any) => ({})) },
    preventionBenefitUse: { deleteMany: vi.fn(), upsert: vi.fn() }, preventionProgress: { deleteMany: vi.fn(async (_a?: any) => count()) },
    preventionCheckIn: { deleteMany: vi.fn(async (_a?: any) => count()) },
    agentReviewRevision: { deleteMany: vi.fn(async (_a?: any) => count()) },
    documentRequest: { updateMany: vi.fn(async (_a?: any) => count()) },
    policy: { deleteMany: vi.fn(async (_a?: any) => count(2)) },
    activeSession: { deleteMany: vi.fn(async (_a?: any) => count()) },
    passkeyCredential: { deleteMany: vi.fn(async (_a?: any) => count()) },
    webAuthnChallenge: { deleteMany: vi.fn(async (_a?: any) => count()) },
    verificationToken: { deleteMany: vi.fn(async (_a?: any) => count()) },
    notificationPreference: { deleteMany: vi.fn(async (_a?: any) => count()) },
    notificationEvent: { deleteMany: vi.fn(async (_a?: any) => count()) },
    securityEvent: { deleteMany: vi.fn(async (_a?: any) => count()) },
    accessGrant: { deleteMany: vi.fn(async (_a?: any) => count()) },
    invite: { deleteMany: vi.fn(async (_a?: any) => count()) },
    paymentMethod: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    questionnaireResponse: { deleteMany: vi.fn(async (_a?: any) => count(3)) },
    userTask: { deleteMany: vi.fn(async (_a?: any) => count()) },
    protectionScore: { deleteMany: vi.fn(async (_a?: any) => count()) },
    recommendationInstance: { deleteMany: vi.fn(async (_a?: any) => count()) },
    formSubmission: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    subscription: { updateMany: vi.fn(async (_a?: any) => count(1)) },
    policyholderProfile: { updateMany: vi.fn(async (_a?: any) => count(1)) },
    agentProfile: { updateMany: vi.fn(async (_a?: any) => count()) },
    collaborationMessage: { updateMany: vi.fn(async (_a?: any) => count(4)) },
    collaborationThread: { updateMany: vi.fn(async (_a?: any) => count(2)) },
    questionnaireInstance: { deleteMany: vi.fn(async (_a?: any) => count(2)) },
    referral: { updateMany: vi.fn(async (_a?: any) => count()) },
    consentAudit: { updateMany: vi.fn(async (_a?: any) => count()) },
    dataExportRequest: { updateMany: vi.fn(async (_a?: any) => count(1)) },
    customerRelationship: { updateMany: vi.fn(async (_a?: any) => count(1)) },
    gapInstance: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    lifeEventInstance: { deleteMany: vi.fn(async (_a?: any) => count(2)) },
    riskProfileVersion: { deleteMany: vi.fn(async (_a?: any) => count(3)) },
    // Added when these stores were found surviving erasure: the User row is
    // anonymized rather than deleted, so no FK cascade cleans them up.
    pushDevice: { deleteMany: vi.fn(async (_a?: any) => count(2)) },
    healthBenefitUsage: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    healthRiskAssessment: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    walletMembership: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    policyNote: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    healthShare: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    partnerReferral: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    businessEvent: { deleteMany: vi.fn(async (_a?: any) => count(5)) },
    riskReview: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    userNotificationSettings: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    protectionProfile: { deleteMany: vi.fn(async (_a?: any) => count(1)) },
    user: { update: vi.fn(async (_a?: any) => ({})) },
}

vi.mock('@/lib/db', () => ({
    db: {
        user: { findUnique: vi.fn(), update: vi.fn(async (_a?: any) => ({})) },
        subscription: { findMany: vi.fn(async () => []) },
        policyDocument: { findMany: vi.fn(async () => []) },
        documentRequest: { findMany: vi.fn(async (_a?: any) => []) },
        agentProfile: { findUnique: vi.fn(async (_a?: any) => null) },
        $transaction: vi.fn(async (cb: any, _opts?: any) => cb(tx)),
    },
}))

const mockStripeCancel = vi.fn(async (..._a: any[]) => ({}))
const mockStripeCustomerDel = vi.fn(async (..._a: any[]) => ({}))
vi.mock('@/lib/stripe', () => ({
    stripe: {
        subscriptions: { cancel: (...a: unknown[]) => (mockStripeCancel as any)(...a) },
        customers: { del: (...a: unknown[]) => (mockStripeCustomerDel as any)(...a) },
    },
}))

const mockDeleteFile = vi.fn(async (..._a: any[]) => true)
vi.mock('@/lib/storage', () => ({
    deleteFile: (...a: unknown[]) => (mockDeleteFile as any)(...a),
}))

const mockDeleteBrevo = vi.fn(async (..._a: any[]) => false)
vi.mock('@/lib/brevo', () => ({
    deleteBrevoContact: (...a: unknown[]) => (mockDeleteBrevo as any)(...a),
}))

const mockListUsers = vi.fn(async (..._a: any[]): Promise<any> => ({ data: { users: [] }, error: null }))
const mockAuthDeleteUser = vi.fn(async (..._a: any[]): Promise<any> => ({ error: null }))
vi.mock('@/lib/supabase/admin', () => ({
    createAdminClient: () => ({
        auth: {
            admin: {
                listUsers: (...a: unknown[]) => (mockListUsers as any)(...a),
                deleteUser: (...a: unknown[]) => (mockAuthDeleteUser as any)(...a),
            },
        },
    }),
}))

vi.mock('@/lib/logger', () => ({ logger: vi.fn() }))

import { db } from '@/lib/db'
import { eraseUserData, isAnonymizedEmail } from '@/lib/services/gdpr-erasure.service'

const mockUserFind = vi.mocked(db.user.findUnique)
const mockSubsFind = vi.mocked(db.subscription.findMany)
const mockDocsFind = vi.mocked(db.policyDocument.findMany)
const mockTransaction = vi.mocked(db.$transaction)

const USER = { id: 'user-1', email: 'maria@example.com', stripeCustomerId: null, roles: 'policyholder' }

beforeEach(() => {
    vi.clearAllMocks()
    mockUserFind.mockResolvedValue(USER as any)
    mockSubsFind.mockResolvedValue([] as any)
    mockDocsFind.mockResolvedValue([] as any)
    mockListUsers.mockResolvedValue({
        data: { users: [{ id: 'auth-uid-1', email: 'maria@example.com' }] },
        error: null,
    })
    mockAuthDeleteUser.mockResolvedValue({ error: null })
    mockDeleteFile.mockResolvedValue(true)
    mockDeleteBrevo.mockResolvedValue(false)
})

describe('eraseUserData — DB coverage', () => {
    it('clears taxId + consent fields on the user row and fully scrubs the risk/health profile', async () => {
        await eraseUserData('user-1')

        const userData = tx.user.update.mock.calls[0]![0].data
        expect(userData).toMatchObject({
            taxId: null,
            phoneNumber: null,
            aiProcessingConsentVersion: null,
            lastActiveAt: null,
            name: 'Deleted User',
        })
        expect(userData.email).toMatch(/^deleted\+user-1\..*@deleted\.policywallet\.local$/)
        expect(isAnonymizedEmail(userData.email)).toBe(true)

        // The Art. 9 fields the old eraser left behind.
        const profileData = tx.policyholderProfile.updateMany.mock.calls[0]![0].data
        for (const field of [
            'chronicConditions', 'familyMedicalHistory', 'dateOfBirth', 'gender',
            'heightCm', 'weightKg', 'smokingStatus', 'annualIncome', 'occupation',
            'drivingRecord', 'lifeEvents', 'maritalStatus', 'mortgageAmount', 'loanAmount',
            // The life-context columns (Aug 2026) and the answered-fields
            // ledger, found surviving when the protection profile landed.
            'childrenCount', 'residenceType', 'propertiesOwned', 'rentsOutProperty', 'ownsBoat',
            'ownsBusiness', 'businessEmployees', 'savingsAmount', 'valuablesValue', 'activities',
            'cyberExposure', 'retirementPlanning', 'isBuildingManager', 'coverHeldElsewhere',
            'answeredFields',
            // Sept 2026 (fact provenance).
            'incomeDependency', 'factProvenance',
        ]) {
            expect(profileData, `profile scrub must cover ${field}`).toHaveProperty(field)
        }
        expect(profileData.gender).toBeNull()
        expect(profileData.heightCm).toBeNull()
        expect(profileData.residenceType).toBeNull()
        expect(profileData.ownsBusiness).toBe(false)

        // The needs layer is deleted outright and counted in the summary.
        expect(tx.protectionProfile.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } })
    })

    it('erases payment methods, questionnaire answers, gaps, tasks and purges export snapshots', async () => {
        const summary = await eraseUserData('user-1')
        expect(summary.deletedProtectionProfiles).toBe(1)

        expect(tx.paymentMethod.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } })
        expect(tx.questionnaireResponse.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } })
        expect(tx.userTask.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } })
        expect(tx.gapInstance.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } })

        // Export request rows stay (accountability) but the PII snapshot goes.
        const exportPurge = tx.dataExportRequest.updateMany.mock.calls[0]![0]
        expect(exportPurge.where).toEqual({ userId: 'user-1' })
        expect(exportPurge.data.downloadToken).toBeNull()
        expect(exportPurge.data).toHaveProperty('payloadJson')

        // Customer-authored free text is scrubbed, not left readable.
        expect(tx.collaborationMessage.updateMany).toHaveBeenCalledWith({
            where: { senderUserId: 'user-1' },
            data: { body: '[deleted]' },
        })

        // Contact-form rows have no userId — matched by email.
        expect(tx.formSubmission.deleteMany.mock.calls[0]![0].where.email.equals).toBe('maria@example.com')

        expect(summary.deletedPaymentMethods).toBe(1)
        expect(summary.purgedDataExports).toBe(1)
    })
})

describe('eraseUserData — records other people shared with this person', () => {
    it('detaches them, takes this person\'s reply off them, and deletes only the rows this person owns', async () => {
        tx.reviewEntry.findMany.mockResolvedValueOnce([
            { id: 'packet-1', details: { kind: 'packet', note: 'the owner\'s words', file: 'kept', reply: 'their words', progress: 'discuss' } },
        ])
        await eraseUserData('user-1')
        expect(tx.reviewEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: { recipientId: 'user-1', userId: { not: 'user-1' } },
        }))
        expect(tx.reviewEntry.update.mock.calls).toEqual([[{
            where: { id: 'packet-1' },
            data: { recipientId: null, details: { kind: 'packet', note: 'the owner\'s words', file: 'kept' } },
        }]])
        // An advisor's risk decisions are ABOUT this person: deleted, not detached,
        // and before the detaching would hide whom they were about.
        expect(tx.reviewEntry.deleteMany.mock.calls).toEqual([
            [{ where: { recipientId: 'user-1', kind: { in: ['riskDecision', 'riskFigures', 'clientMeeting'] } } }],
            [{ where: { userId: 'user-1' } }],
        ])
        expect(tx.reviewEntry.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(tx.reviewEntry.findMany.mock.invocationCallOrder[0])
        expect(tx.userTask.deleteMany).toHaveBeenCalledWith({ where: { actionUrl: { startsWith: '/customers/user-1/risk' } } })
    })
})

describe('eraseUserData — external systems, ordered for retry safety', () => {
    it('cancels Stripe subscriptions and deletes the Supabase auth identity resolved by email', async () => {
        mockSubsFind.mockResolvedValue([
            { stripeSubscriptionId: 'sub_1' },
            { stripeSubscriptionId: null }, // grandfathered row — skipped
        ] as any)

        const summary = await eraseUserData('user-1')

        expect(mockStripeCancel).toHaveBeenCalledTimes(1)
        expect(mockStripeCancel).toHaveBeenCalledWith('sub_1')
        expect(mockAuthDeleteUser).toHaveBeenCalledWith('auth-uid-1')
        expect(summary.stripeSubscriptionsCancelled).toBe(1)
        expect(summary.authUserDeleted).toBe(true)
    })

    it('a Stripe failure aborts BEFORE auth/storage/DB are touched (retryable)', async () => {
        mockSubsFind.mockResolvedValue([{ stripeSubscriptionId: 'sub_1' }] as any)
        mockStripeCancel.mockRejectedValue(Object.assign(new Error('rate limited'), { code: 'rate_limit' }))

        await expect(eraseUserData('user-1')).rejects.toThrow(/Stripe cancellation failed/)
        expect(mockDeleteBrevo).not.toHaveBeenCalled()
        expect(mockListUsers).not.toHaveBeenCalled()
        expect(mockDeleteFile).not.toHaveBeenCalled()
        expect(mockTransaction).not.toHaveBeenCalled()
    })

    it('tolerates already-gone Stripe subscriptions (resource_missing)', async () => {
        mockSubsFind.mockResolvedValue([{ stripeSubscriptionId: 'sub_gone' }] as any)
        mockStripeCancel.mockRejectedValue(Object.assign(new Error('no such sub'), { code: 'resource_missing' }))

        const summary = await eraseUserData('user-1')
        expect(summary.stripeSubscriptionsCancelled).toBe(0)
        expect(mockTransaction).toHaveBeenCalledTimes(1)
    })

    it('tolerates an already-cancelled subscription on retry (invalid_request_error, not resource_missing)', async () => {
        mockSubsFind.mockResolvedValue([{ stripeSubscriptionId: 'sub_1' }] as any)
        mockStripeCancel.mockRejectedValue(
            Object.assign(new Error('This subscription has already been canceled.'), { code: 'invalid_request_error' })
        )

        const summary = await eraseUserData('user-1')
        expect(summary.stripeSubscriptionsCancelled).toBe(0)
        expect(mockTransaction).toHaveBeenCalledTimes(1)
    })

    it('a storage failure aborts before the DB transaction (file list re-derivable on retry)', async () => {
        mockDocsFind.mockResolvedValue([
            { id: 'doc-1', fileUrl: 'https://x/storage/v1/object/public/policies/a.pdf' },
        ] as any)
        mockDeleteFile.mockResolvedValue(false)

        await expect(eraseUserData('user-1')).rejects.toThrow(/Storage deletion failed/)
        expect(mockTransaction).not.toHaveBeenCalled()
    })

    it('deletes every owned policy document from storage on the happy path', async () => {
        mockDocsFind.mockResolvedValue([
            { id: 'doc-1', fileUrl: 'url-1' },
            { id: 'doc-2', fileUrl: 'url-2' },
        ] as any)

        const summary = await eraseUserData('user-1')
        expect(mockDeleteFile).toHaveBeenCalledTimes(2)
        expect(summary.storageFilesDeleted).toBe(2)
    })

    it('proceeds when the auth identity is already absent (idempotent re-run)', async () => {
        mockListUsers.mockResolvedValue({ data: { users: [] }, error: null })

        const summary = await eraseUserData('user-1')
        expect(mockAuthDeleteUser).not.toHaveBeenCalled()
        expect(summary.authUserDeleted).toBe(false)
        expect(mockTransaction).toHaveBeenCalledTimes(1)
    })

    it('skips the auth lookup entirely for an already-anonymized row (prior partial run)', async () => {
        mockUserFind.mockResolvedValue({
            id: 'user-1',
            email: 'deleted+user-1.123@deleted.policywallet.local',
            roles: 'policyholder',
        } as any)

        const summary = await eraseUserData('user-1')
        expect(mockListUsers).not.toHaveBeenCalled()
        expect(summary.authUserDeleted).toBe(false)
    })

    it('unclaims the row BEFORE the auth identity goes, so a half-finished erasure opens to no one (security review 2026-11-25, C1)', async () => {
        // The storage step after the auth deletion can throw and is retried;
        // until the final anonymisation the row keeps its address. Claimed and
        // identity-less, anyone registering that address at Supabase would
        // sign straight into it.
        mockDocsFind.mockResolvedValue([{ id: 'doc-1', fileUrl: 'https://x/storage/v1/object/public/policies/a.pdf' }] as any)
        mockDeleteFile.mockResolvedValue(false)
        await expect(eraseUserData('user-1')).rejects.toThrow(/Storage deletion failed/)
        const unclaim = vi.mocked(db.user.update).mock.calls.findIndex((c: any[]) => c[0]?.data && 'termsVersionAccepted' in c[0].data && c[0].data.termsVersionAccepted === null)
        expect(unclaim).toBeGreaterThanOrEqual(0)
        const unclaimOrder = vi.mocked(db.user.update).mock.invocationCallOrder[unclaim]
        expect(mockAuthDeleteUser).toHaveBeenCalled()
        expect(unclaimOrder).toBeLessThan(mockAuthDeleteUser.mock.invocationCallOrder[0])
        expect(mockTransaction).not.toHaveBeenCalled()
    })

    it('a failed auth deletion aborts before the DB transaction', async () => {
        mockAuthDeleteUser.mockResolvedValue({ error: { message: 'boom' } } as any)

        await expect(eraseUserData('user-1')).rejects.toThrow(/auth deleteUser failed/)
        expect(mockTransaction).not.toHaveBeenCalled()
    })

    it('deletes the Brevo contact by original email, and a Brevo failure aborts before auth/storage/DB', async () => {
        mockDeleteBrevo.mockResolvedValueOnce(true)
        const summary = await eraseUserData('user-1')
        expect(mockDeleteBrevo).toHaveBeenCalledWith('maria@example.com')
        expect(summary.brevoContactDeleted).toBe(true)

        mockDeleteBrevo.mockRejectedValueOnce(new Error('Brevo contact deletion failed (500): boom'))
        await expect(eraseUserData('user-1')).rejects.toThrow(/Brevo contact deletion failed/)
        expect(mockTransaction).toHaveBeenCalledTimes(1) // only the first, successful run
    })

    it('terminates the B2B relationships on both sides (owner decision #1)', async () => {
        await eraseUserData('user-1')
        expect(tx.customerRelationship.updateMany).toHaveBeenCalledWith({
            where: { OR: [{ policyholderUserId: 'user-1' }, { agentUserId: 'user-1' }] },
            data: { status: 'terminated' },
        })
    })

    it('deletes the Stripe customer object, tolerating already-gone (owner decision #9)', async () => {
        mockUserFind.mockResolvedValue({ ...USER, stripeCustomerId: 'cus_123' } as any)
        const summary = await eraseUserData('user-1')
        expect(mockStripeCustomerDel).toHaveBeenCalledWith('cus_123')
        expect(summary.stripeCustomerDeleted).toBe(true)

        mockUserFind.mockResolvedValue({ ...USER, stripeCustomerId: 'cus_gone' } as any)
        mockStripeCustomerDel.mockRejectedValueOnce(Object.assign(new Error('nope'), { code: 'resource_missing' }))
        const retry = await eraseUserData('user-1')
        expect(retry.stripeCustomerDeleted).toBe(false)
    })

    it('skips Stripe customer deletion when no customer id exists', async () => {
        const summary = await eraseUserData('user-1')
        expect(mockStripeCustomerDel).not.toHaveBeenCalled()
        expect(summary.stripeCustomerDeleted).toBe(false)
    })

    it('throws for an unknown user', async () => {
        mockUserFind.mockResolvedValue(null)
        await expect(eraseUserData('nope')).rejects.toThrow('User not found')
    })

    it('refuses to erase an account that still holds the admin role', async () => {
        mockUserFind.mockResolvedValue({ ...USER, roles: 'policyholder,admin' } as any)

        await expect(eraseUserData('user-1')).rejects.toThrow(/admin/)
        expect(mockStripeCancel).not.toHaveBeenCalled()
        expect(mockListUsers).not.toHaveBeenCalled()
        expect(mockTransaction).not.toHaveBeenCalled()
    })
})

describe('eraseUserData — files outside the policies', () => {
    const stored = (key: string, host = 'app.supabase.co') => `https://${host}/storage/v1/object/public/uploads/${key}`
    const requests = vi.mocked(db.documentRequest.findMany)
    const profile = vi.mocked(db.agentProfile.findUnique)

    beforeEach(() => {
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://app.supabase.co')
        requests.mockResolvedValue([])
        profile.mockResolvedValue(null)
        return () => vi.unstubAllEnvs()
    })

    it('deletes what the client sent to an advisor, and clears the link on the request that stays', async () => {
        requests.mockResolvedValue([{ id: 'r1', uploadedDocumentUrl: stored('requests/r1/a.pdf') }] as any)
        const summary = await eraseUserData('user-1')

        // The client's side only: an advisor's erasure must not take a client's file.
        expect(requests.mock.calls[0][0]!.where!.relationship).toEqual({ policyholderUserId: 'user-1' })
        expect(mockDeleteFile.mock.calls).toEqual([[stored('requests/r1/a.pdf')]])
        expect(summary.storageFilesDeleted).toBe(1)
        expect(tx.documentRequest.updateMany).toHaveBeenCalledWith({
            where: { relationship: { policyholderUserId: 'user-1' } },
            data: { uploadedDocumentUrl: null },
        })
    })

    it("deletes an advisor's licence files and logo", async () => {
        profile.mockResolvedValue({
            logoUrl: stored('agent/user-1/logo/l.png'),
            documents: [{ type: 'license', url: stored('agent/user-1/license/a.pdf') }, { type: 'license' }, null],
        } as any)
        await eraseUserData('user-1')
        expect(mockDeleteFile.mock.calls.flat()).toEqual([
            stored('agent/user-1/logo/l.png'),
            stored('agent/user-1/license/a.pdf'),
        ])
    })

    it('a file that will not delete stops the erasure before the rows that name it are cleared', async () => {
        requests.mockResolvedValue([{ id: 'r1', uploadedDocumentUrl: stored('requests/r1/a.pdf') }] as any)
        mockDeleteFile.mockResolvedValue(false)
        await expect(eraseUserData('user-1')).rejects.toThrow(/Storage deletion failed for 1 document\(s\): request r1/)
        expect(mockTransaction).not.toHaveBeenCalled()
    })

    it("never deletes a file these rows do not own, whatever link they hold", async () => {
        requests.mockResolvedValue([
            { id: 'r1', uploadedDocumentUrl: stored('requests/r2/other.pdf') },
            { id: 'r3', uploadedDocumentUrl: 'https://app.supabase.co/storage/v1/object/public/policies/someone.pdf' },
            { id: 'r4', uploadedDocumentUrl: stored('requests/r4/a.pdf', 'other.supabase.co') },
            { id: 'r5', uploadedDocumentUrl: stored('requests/r5/%2e%2e%2fr2/other.pdf') },
        ] as any)
        profile.mockResolvedValue({ logoUrl: stored('agent/user-2/logo/l.png'), documents: null } as any)
        await eraseUserData('user-1')
        expect(mockDeleteFile).not.toHaveBeenCalled()
        expect(mockTransaction).toHaveBeenCalledTimes(1)
    })
})

describe('eraseUserData — the life-event stores', () => {
    it('deletes life events and risk profile versions', async () => {
        // The erasure model is anonymize-in-place: the User row SURVIVES, so
        // `ON DELETE CASCADE` never fires. A store left off the transaction
        // outlives the request that asked for it to go — and life events are
        // marriage, divorce, births and health changes.
        mockUserFind.mockResolvedValue({ id: 'u1', email: 'a@b.gr', roles: 'policyholder' } as any)
        const summary = await eraseUserData('u1')

        expect(tx.lifeEventInstance.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } })
        expect(tx.riskProfileVersion.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } })

        // The counts must reach the summary, because the DSR decision log is
        // what evidences the erasure. They are read POSITIONALLY out of a
        // Promise.all, so an insertion without a matching name silently shifts
        // every count after it — which is exactly what this catches.
        expect(summary.deletedLifeEvents).toBe(2)
        expect(summary.deletedRiskProfileVersions).toBe(3)
    })
})
