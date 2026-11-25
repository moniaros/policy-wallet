/**
 * The self-service data-export routes: the expiry flip must PURGE the stored
 * full-PII snapshot (payloadJson previously lived forever after "expired"),
 * a wrong/missing token returns status JSON and never the payload, and the
 * POST failure path must not echo internal error messages to the client.
 * Audit: docs/audits/gdpr-deletion-erasure-2026-07.md
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/api-guard', () => ({
    withApiGuard: (_config: unknown, handler: (ctx: any) => Promise<Response>) => handler,
}))

vi.mock('@/lib/db', () => ({
    db: {
        dataExportRequest: {
            findFirst: vi.fn(),
            create: vi.fn(),
            update: vi.fn(async () => ({})),
        },
    },
}))

const mockBuildPayload = vi.fn()
vi.mock('@/lib/services/compliance.service', () => ({
    buildUserDataExportPayload: (...a: unknown[]) => (mockBuildPayload as any)(...a),
}))

import { db } from '@/lib/db'
import { GET } from '@/app/api/v1/me/data-export/[id]/route'
import { POST } from '@/app/api/v1/me/data-export/route'

const mockFindFirst = vi.mocked(db.dataExportRequest.findFirst)
const mockCreate = vi.mocked(db.dataExportRequest.create)
const mockUpdate = vi.mocked(db.dataExportRequest.update)

const AUTH = { auth: { dbUser: { id: 'user-1', preferredLanguage: 'en' } } }

function exportRow(overrides: Record<string, unknown> = {}) {
    return {
        id: 'exp-1',
        userId: 'user-1',
        status: 'completed',
        requestedAt: new Date('2026-07-01T00:00:00Z'),
        startedAt: new Date('2026-07-01T00:00:01Z'),
        completedAt: new Date('2026-07-01T00:00:02Z'),
        expiresAt: new Date(Date.now() + 60_000),
        downloadToken: 'tok123',
        payloadJson: { user: { email: 'maria@example.com' } },
        errorMessage: null,
        ...overrides,
    }
}

const getCtx = (url: string) => ({
    ...AUTH,
    params: { id: 'exp-1' },
    req: new Request(url),
})

beforeEach(() => {
    vi.clearAllMocks()
    mockUpdate.mockResolvedValue({} as any)
})

describe('GET /api/v1/me/data-export/[id]', () => {
    it('purges the PII snapshot and the token when flipping to expired', async () => {
        mockFindFirst.mockResolvedValue(exportRow({ expiresAt: new Date(Date.now() - 1000) }) as any)

        const res = await (GET as any)(getCtx('http://localhost/api/v1/me/data-export/exp-1?token=tok123'))
        const body = await res.json()

        expect(mockUpdate).toHaveBeenCalledTimes(1)
        const update = mockUpdate.mock.calls[0]![0] as any
        expect(update.data.status).toBe('expired')
        expect(update.data.downloadToken).toBeNull()
        expect(update.data).toHaveProperty('payloadJson') // Prisma.JsonNull sentinel
        // And the response must not hand out the (valid-token) download anyway.
        expect(JSON.stringify(body)).not.toContain('maria@example.com')
    })

    it('a wrong token returns status metadata, never the payload', async () => {
        mockFindFirst.mockResolvedValue(exportRow() as any)

        const res = await (GET as any)(getCtx('http://localhost/api/v1/me/data-export/exp-1?token=WRONG'))
        const body = await res.json()

        expect(JSON.stringify(body)).not.toContain('maria@example.com')
        expect(res.headers.get('Content-Disposition')).toBeNull()
    })

    it('a valid token within TTL streams the payload as a download', async () => {
        mockFindFirst.mockResolvedValue(exportRow() as any)

        const res = await (GET as any)(getCtx('http://localhost/api/v1/me/data-export/exp-1?token=tok123'))

        expect(res.headers.get('Content-Disposition')).toContain('attachment')
        expect(await res.text()).toContain('maria@example.com')
    })

    it('is scoped to the requesting user (foreign id → 404)', async () => {
        mockFindFirst.mockResolvedValue(null)

        const res = await (GET as any)(getCtx('http://localhost/api/v1/me/data-export/exp-1'))

        expect(res.status).toBe(404)
        expect((mockFindFirst.mock.calls[0]![0] as any).where).toMatchObject({ userId: 'user-1' })
    })
})

describe('POST /api/v1/me/data-export', () => {
    it('does not echo internal error messages on failure', async () => {
        mockCreate.mockResolvedValue({ id: 'exp-1' } as any)
        mockBuildPayload.mockRejectedValue(new Error('connect ECONNREFUSED db.internal:5432'))

        const res = await (POST as any)({ ...AUTH })
        const text = await res.text()

        expect(res.status).toBe(500)
        expect(text).not.toContain('ECONNREFUSED')
        expect(text).not.toContain('db.internal')
        // ...but the row keeps the real reason for the admin queue.
        const failedWrite = (mockUpdate.mock.calls.at(-1)?.[0] as any).data
        expect(failedWrite.status).toBe('failed')
        expect(failedWrite.errorMessage).toContain('ECONNREFUSED')
    })
})

/**
 * A14 (journeys audit 2026-11-25): an Art. 15/20 export answered without the
 * personal data the service actually processes. The policy rows carried their
 * columns and document METADATA only — not what was read from the documents
 * (`acordData`: insured persons, beneficiaries, vehicle, coverages, health
 * data) and not the documents. lib/services/export-policy-records.ts now adds
 * both: the extracted data (placeholder strings scrubbed, everything else
 * byte for byte) and a link per document to the authorised document endpoint,
 * which re-checks access and hands out a short-lived signed URL.
 */
describe('the export carries what was read from the documents, and the documents (A14)', () => {
    const readSource = async (rel: string) => (await import('node:fs')).readFileSync(rel, 'utf-8')
    const records = () =>
        vi.importActual<typeof import('@/lib/services/export-policy-records')>('@/lib/services/export-policy-records')

    const row = () => ({
        id: 'pol 1',
        policyNumber: 'GR-555',
        insurerName: 'Interamerican',
        lineOfBusiness: 'health',
        startDate: new Date('2026-01-01T00:00:00Z'),
        endDate: new Date('2027-01-01T00:00:00Z'),
        createdAt: new Date('2026-01-02T00:00:00Z'),
        updatedAt: new Date('2026-01-03T00:00:00Z'),
        acordData: {
            insuredPersons: [{ name: 'Μαρία Παπαδοπούλου', dateOfBirth: '1980-04-02' }],
            health: { preExistingConditions: ['άσθμα'] },
            policyHolder: { policyNumber: 'PENDING-1786738708923' },
            extraction: { insurer: '__PENDING_EXTRACTION__', summaryLanguage: 'el' },
        },
        documents: [
            { id: 'doc/1', fileName: 'Ασφαλιστήριο υγείας.pdf', fileSize: 1200, source: 'policyholder', processingStatus: 'completed', uploadedAt: new Date('2026-01-02T00:00:00Z') },
        ],
    })

    it('includes the extracted data, untouched where it holds no placeholder', async () => {
        const { exportPolicyRecord } = await records()
        const out = exportPolicyRecord(row() as any, 'https://policywallet.gr') as any
        expect(out.extractedData.insuredPersons[0]).toEqual({ name: 'Μαρία Παπαδοπούλου', dateOfBirth: '1980-04-02' })
        expect(out.extractedData.health.preExistingConditions).toEqual(['άσθμα'])
        expect(out.extractedData.extraction.summaryLanguage).toBe('el')
        // The raw column is not duplicated under its storage name.
        expect(out).not.toHaveProperty('acordData')
    })

    it('scrubs placeholders the product never renders — they are not data about the person', async () => {
        const { exportPolicyRecord } = await records()
        const json = JSON.stringify(exportPolicyRecord(row() as any, 'https://policywallet.gr'))
        expect(json).not.toMatch(/PENDING-1786738708923|__PENDING_EXTRACTION__/)
    })

    it('links every document through the authorised endpoint, never the storage bucket', async () => {
        const { exportPolicyRecord, DOCUMENT_DOWNLOAD_TERMS } = await records()
        const out = exportPolicyRecord(row() as any, 'https://policywallet.gr/') as any
        expect(out.documents[0].downloadUrl).toBe('https://policywallet.gr/api/v1/policies/pol%201/documents/doc%2F1')
        expect(out.documents[0].uploadedAt).toBe('2026-01-02T00:00:00.000Z')
        expect(JSON.stringify(out)).not.toMatch(/supabase|storage\/v1/i)
        expect(DOCUMENT_DOWNLOAD_TERMS.requiresSignIn).toBe(true)
        expect(DOCUMENT_DOWNLOAD_TERMS.signedUrlExpiresAfterSeconds).toBeLessThanOrEqual(15 * 60)
    })

    it('the endpoint the links name re-authorises on every open and signs a short-lived URL', async () => {
        const endpoint = await readSource('app/api/v1/policies/[id]/documents/[docId]/route.ts')
        expect(endpoint).toMatch(/getPolicyAccess\(/)
        expect(endpoint).toMatch(/signStoredObject\(document, DOWNLOAD_SIGNED_URL_EXPIRY_SECONDS\)/)
    })

    it('the builder selects acordData and maps every policy through exportPolicyRecord', async () => {
        const svc = (await readSource('lib/services/compliance.service.ts')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
        const policySelect = svc.slice(svc.indexOf('db.policy.findMany('), svc.indexOf('db.subscription.findMany('))
        expect(policySelect).toMatch(/acordData: true/)
        expect(policySelect).toMatch(/documents: \{[\s\S]*id: true/)
        expect(svc).toMatch(/policies: policies\.map\(\(policy\) => exportPolicyRecord\(policy, getSiteOrigin\(\)\)\)/)
        expect(svc).toMatch(/documentDownloads: DOCUMENT_DOWNLOAD_TERMS/)
    })

    it('what the builder returns is what the download hands back', async () => {
        const payload = {
            policies: [
                {
                    id: 'p1',
                    extractedData: { insuredPersons: [{ name: 'Μαρία' }] },
                    documents: [{ downloadUrl: 'https://policywallet.gr/api/v1/policies/p1/documents/d1' }],
                },
            ],
        }
        mockCreate.mockResolvedValue({ id: 'exp-1' } as any)
        mockBuildPayload.mockResolvedValue(payload)
        mockUpdate.mockImplementation((async (args: any) => ({
            id: 'exp-1',
            status: 'completed',
            requestedAt: new Date(),
            completedAt: new Date(),
            expiresAt: new Date(Date.now() + 1000),
            ...args.data,
        })) as any)
        const res = await (POST as any)({ ...AUTH })
        expect(res.status).toBe(200)
        const stored = (mockUpdate.mock.calls.find((c) => (c[0] as any).data.status === 'completed')?.[0] as any).data.payloadJson
        expect(stored.policies[0].extractedData.insuredPersons[0].name).toBe('Μαρία')
        expect(stored.policies[0].documents[0].downloadUrl).toMatch(/\/api\/v1\/policies\/p1\/documents\/d1$/)
    })
})
