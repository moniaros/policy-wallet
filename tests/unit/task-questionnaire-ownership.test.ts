import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth-helpers', () => ({ getAuthenticatedUserOrNull: vi.fn() }))
vi.mock('@/lib/db', () => ({
    db: {
        userTask: { create: vi.fn() },
        customerRelationship: { findFirst: vi.fn() },
        questionnaireInstance: { findUnique: vi.fn(), update: vi.fn() },
        questionnaireResponse: { create: vi.fn() },
        // Read outside the transaction so the tx stays at its three writes.
        policyholderProfile: { findUnique: vi.fn() },
        $transaction: vi.fn(),
    },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Mock the cross-side notification + score-refresh seams so the submit path
// under test doesn't pull in the real notification/email/gap-engine modules.
vi.mock('@/lib/notifications', () => ({ notifyCounterparty: vi.fn() }))
vi.mock('@/lib/services/gap-engine', () => ({ refreshProtectionScore: vi.fn() }))

import { getAuthenticatedUserOrNull } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { notifyCounterparty } from '@/lib/notifications'
import { refreshProtectionScore } from '@/lib/services/gap-engine'
import { createUserTask } from '@/app/(protected)/tasks/taskActions'
import { submitQuestionnaireResponse } from '@/app/(protected)/tasks/actions'

const mockAuth = vi.mocked(getAuthenticatedUserOrNull)
const mockTaskCreate = vi.mocked(db.userTask.create)
const mockRelFind = vi.mocked(db.customerRelationship.findFirst)
const mockInstanceFind = vi.mocked(db.questionnaireInstance.findUnique)
const mockNotify = vi.mocked(notifyCounterparty)
const mockRefreshScore = vi.mocked(refreshProtectionScore)

const AGENT = { dbUser: { id: 'agent-1', roles: 'agent' } } as any

beforeEach(() => {
    vi.clearAllMocks()
    mockTaskCreate.mockResolvedValue({ id: 'task-1' } as any)
})

describe('createUserTask — recipient must be self or a related customer', () => {
    it('rejects assigning a task to an arbitrary user with no relationship', async () => {
        mockAuth.mockResolvedValue(AGENT)
        mockRelFind.mockResolvedValue(null)

        const res = await createUserTask({ userId: 'stranger-9', title: 'x' } as any)

        expect(res).toEqual({ success: false, error: 'Unauthorized' })
        expect(mockTaskCreate).not.toHaveBeenCalled()
    })

    it('allows assigning to a customer the agent has an active relationship with', async () => {
        mockAuth.mockResolvedValue(AGENT)
        mockRelFind.mockResolvedValue({ id: 'rel-1' } as any)

        const res = await createUserTask({ userId: 'cust-2', title: 'Renew' } as any)

        expect(res).toEqual({ success: true, taskId: 'task-1' })
        expect(mockRelFind).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    agentUserId: 'agent-1',
                    policyholderUserId: 'cust-2',
                    status: 'active',
                },
            })
        )
    })

    // This test's name said "active" long before the query did. Termination
    // flips the status but keeps the row, so an agent who had been dismissed
    // could still push tasks into their former customer's action list — while
    // the termination action's docstring promised access had stopped.
    it('refuses once the relationship is terminated', async () => {
        mockAuth.mockResolvedValue(AGENT)
        // The query now filters on status, so a terminated row simply does not
        // come back — the same shape as "no relationship at all".
        mockRelFind.mockResolvedValue(null)

        const res = await createUserTask({ userId: 'cust-2', title: 'Renew' } as any)

        expect(res).toEqual({ success: false, error: 'Unauthorized' })
        expect(mockTaskCreate).not.toHaveBeenCalled()
        expect(mockRelFind).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    status: 'active',
                }),
            })
        )
    })

    it('a task leads only to a page of this app — never to an address the agent chose', async () => {
        mockAuth.mockResolvedValue(AGENT)
        mockRelFind.mockResolvedValue({ id: 'rel-1' } as any)
        for (const actionUrl of ['https://attacker.example/login', '//attacker.example', '/\\attacker.example', 'javascript:alert(1)', 'tel:+79001234567']) {
            expect(await createUserTask({ userId: 'cust-2', title: 'x', actionUrl } as any)).toMatchObject({ success: false })
        }
        expect(mockTaskCreate).not.toHaveBeenCalled()
        await createUserTask({ userId: 'cust-2', title: 'x', actionUrl: '/wallet/p1' } as any)
        expect(mockTaskCreate.mock.calls[0][0].data).toMatchObject({ actionUrl: '/wallet/p1' })
    })

    it('allows self-assignment without a relationship lookup', async () => {
        mockAuth.mockResolvedValue(AGENT)
        const res = await createUserTask({ userId: 'agent-1', title: 'Personal note' } as any)
        expect(res).toEqual({ success: true, taskId: 'task-1' })
        expect(mockRelFind).not.toHaveBeenCalled()
    })
})

describe('submitQuestionnaireResponse — only the recipient may answer', () => {
    it('rejects a caller who is not the instance recipient, without writing', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({ sentToUserId: 'someone-else' } as any)

        await expect(submitQuestionnaireResponse('inst-1', {} as any)).rejects.toThrow('Unauthorized')
        expect(db.$transaction).not.toHaveBeenCalled()
    })

    it.each([
        ['dismissed', { agentUserId: 'agent-9', status: 'terminated' }],
        ['replaced by a colleague', { agentUserId: 'agent-2', status: 'active' }],
    ])('sends no answers to an advisor who has been %s', async (_how, relationship) => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1', sentByUserId: 'agent-9', relationship,
            template: { name: 'Health', questions: [{ id: 'notes', type: 'text' }] },
        } as any)
        await expect(submitQuestionnaireResponse('inst-1', { notes: 'x' } as any)).rejects.toThrow('not found')
        expect(db.$transaction).not.toHaveBeenCalled()
        expect(mockNotify).not.toHaveBeenCalled()
    })

    it('rejects missing required choices even if the form is bypassed', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1',
            sentByUserId: 'agent-9',
            relationship: { agentUserId: 'agent-9', status: 'active' },
            template: { questions: [{ id: 'ok', type: 'boolean', required: true }, { id: 'notes' }] },
        } as any)
        await expect(submitQuestionnaireResponse('inst-1', { notes: 'filled' } as any)).rejects.toThrow('Incomplete')
        expect(db.$transaction).not.toHaveBeenCalled()
    })

    it('proceeds for the intended recipient, notifies the sending agent, and refreshes the score', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1', name: 'Maria K.' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1',
            sentByUserId: 'agent-9',
            relationship: { agentUserId: 'agent-9', status: 'active' },
            template: { name: 'Motor Review', questions: [{ id: 'notes', type: 'text' }] },
        } as any)
        vi.mocked(db.$transaction).mockResolvedValue({ responseId: 'r-1' } as any)
        mockRefreshScore.mockResolvedValue({ protectionScore: { overallScore: 72 } } as any)

        const res = await submitQuestionnaireResponse('inst-1', { notes: 'review' } as any)

        // profileFieldsUpdated is [] here: the template asks nothing that maps
        // to a risk-profile field, so the assessment is refreshed but cannot
        // move. No score VALUE comes back — the protection score was removed
        // from the product (Aug 2026, PW-MOBILE-TRANSFORM-01 H-001) and the
        // success screen states facts, not verdicts.
        expect(res).toEqual({
            success: true,
            responseId: 'r-1',
            profileFieldsUpdated: [],
        })
        // The agent who sent it is notified (no longer a silent handoff), deep-linked
        // to the customer via the customer's userId.
        expect(mockNotify).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: 'agent-9',
                eventType: 'questionnaire_completed',
                relatedObjectType: 'customer',
                relatedObjectId: 'user-1',
            })
        )
        expect(mockRefreshScore).toHaveBeenCalledWith('user-1')
    })

    it('still succeeds when the score refresh fails — it must not fail the submission', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1',
            sentByUserId: 'agent-9',
            relationship: { agentUserId: 'agent-9', status: 'active' },
            template: { name: 'Motor Review', questions: [{ id: 'notes', type: 'text' }] },
        } as any)
        vi.mocked(db.$transaction).mockResolvedValue({ responseId: 'r-1' } as any)
        mockRefreshScore.mockRejectedValue(new Error('engine down'))

        const res = await submitQuestionnaireResponse('inst-1', { notes: 'review' } as any)
        expect(res).toEqual({
            success: true,
            responseId: 'r-1',
            profileFieldsUpdated: [],
        })
    })

    // F-01: answers that map to risk-profile fields must reach the profile the
    // Protection Score reads — otherwise an advisor can send a questionnaire,
    // get it back, and watch the score sit exactly where it was.
    it('writes mapped answers to the risk profile inside the response transaction', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1',
            sentByUserId: 'agent-9',
            relationship: { agentUserId: 'agent-9', status: 'active' },
            template: {
                name: 'Risk Profile',
                questions: [
                    { id: 'risk.dependentsCount', type: 'number' },
                    { id: 'risk.ownsHome', type: 'boolean' },
                    { id: 'notes' },
                ],
            },
        } as any)

        const tx = {
            questionnaireResponse: { create: vi.fn().mockResolvedValue({ id: 'r-1' }) },
            questionnaireInstance: { update: vi.fn() },
            policyholderProfile: { upsert: vi.fn() },
        }
        vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))
        mockRefreshScore.mockResolvedValue({ protectionScore: { overallScore: 61 } } as any)

        const res = await submitQuestionnaireResponse('inst-1', {
            'risk.dependentsCount': 2,
            'risk.ownsHome': true,
            notes: 'prefers email',
        } as any)

        expect(tx.questionnaireInstance.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'inst-1', sentToUserId: 'user-1', status: 'pending' },
        }))
        expect(res.profileFieldsUpdated).toEqual(['dependentsCount', 'ownsHome'])
        // `answeredFields` rides along deliberately: a client answering "no, I
        // don't own a home" writes `ownsHome: false`, which is the column
        // default — so without a record of the question having been ASKED, a
        // completed questionnaire could not move the risk assessment at all.
        // Since Sept 2026 the write goes through applyFactWrites, so the row
        // also records WHO said so and how precisely (fact_provenance).
        const questionnaire = { source: 'questionnaire', precision: 'exact', at: expect.any(String) }
        const facts = {
            dependentsCount: 2,
            ownsHome: true,
            answeredFields: ['dependentsCount', 'ownsHome'],
            factProvenance: { dependentsCount: questionnaire, ownsHome: questionnaire },
        }
        expect(tx.policyholderProfile.upsert).toHaveBeenCalledWith({
            where: { userId: 'user-1' },
            create: { userId: 'user-1', ...facts },
            update: facts,
        })
    })

    it('does not touch the profile when no answer maps to a risk field', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue({
            sentToUserId: 'user-1',
            sentByUserId: 'agent-9',
            relationship: { agentUserId: 'agent-9', status: 'active' },
            template: { name: 'Notes', questions: [{ id: 'notes' }] },
        } as any)

        const tx = {
            questionnaireResponse: { create: vi.fn().mockResolvedValue({ id: 'r-2' }) },
            questionnaireInstance: { update: vi.fn() },
            policyholderProfile: { upsert: vi.fn() },
        }
        vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))
        mockRefreshScore.mockResolvedValue({ protectionScore: { overallScore: 40 } } as any)

        await submitQuestionnaireResponse('inst-1', { notes: 'call me' } as any)

        expect(tx.policyholderProfile.upsert).not.toHaveBeenCalled()
    })

    it('throws when the instance does not exist', async () => {
        mockAuth.mockResolvedValue({ dbUser: { id: 'user-1' } } as any)
        mockInstanceFind.mockResolvedValue(null)
        await expect(submitQuestionnaireResponse('missing', {} as any)).rejects.toThrow('Questionnaire not found')
    })
})
