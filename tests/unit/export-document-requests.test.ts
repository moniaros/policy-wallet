import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
    user: { id: "u1", createdAt: new Date(0), updatedAt: new Date(0), consentUpdatedAt: null, policyholderProfile: null, agentProfile: null },
    documentRequests: vi.fn(),
}))
// Everything else the person has is empty here.
vi.mock("@/lib/db", () => ({
    db: new Proxy({}, {
        get: (_target, model) => ({
            findUnique: async () => (model === "user" ? h.user : null),
            findFirst: async () => null,
            findMany: async (args: unknown) => (model === "documentRequest" ? h.documentRequests(args) : []),
        }),
    }),
}))
vi.mock("@/lib/gaps/gap-rows", () => ({ readGapHistory: async () => [] }))

import { buildUserDataExportPayload } from "@/lib/services/compliance.service"

const row = (over: Record<string, unknown> = {}) => ({
    id: "r1", threadId: "t1", documentType: "id_card", instruction: "Στείλτε την ταυτότητα", urgency: "normal",
    status: "uploaded", dueDate: null, createdAt: new Date("2026-11-01T00:00:00Z"), completedAt: new Date("2026-11-02T00:00:00Z"),
    uploadedDocumentUrl: "https://app.supabase.co/storage/v1/object/public/uploads/requests/r1/a.pdf",
    relationship: { status: "active" },
    ...over,
})

beforeEach(() => vi.clearAllMocks())

/** What an advisor asked for, and what the person sent, were in no export. */
describe("the data export lists the documents an advisor asked for", () => {
    it("reads the requests addressed to this person, and links a file through the guarded route", async () => {
        h.documentRequests.mockResolvedValue([row()])
        const { documentRequests } = await buildUserDataExportPayload("u1")
        expect(h.documentRequests.mock.calls[0][0].where).toEqual({ relationship: { policyholderUserId: "u1" } })
        expect(documentRequests).toEqual([expect.objectContaining({
            documentType: "id_card",
            instruction: "Στείλτε την ταυτότητα",
            completedAt: "2026-11-02T00:00:00.000Z",
            fileHeld: true,
            downloadUrl: expect.stringMatching(/^https?:\/\/[^/]+\/api\/v1\/collaboration\/document-requests\/r1$/),
        })])
        // The bucket is private; its address is no use to the reader.
        expect(JSON.stringify(documentRequests)).not.toContain("/storage/v1/")
    })

    it("offers no link that would not open, but still says a file is held", async () => {
        h.documentRequests.mockResolvedValue([
            row({ relationship: { status: "terminated" } }),
            row({ status: "pending", uploadedDocumentUrl: null }),
        ])
        const { documentRequests } = await buildUserDataExportPayload("u1")
        expect(documentRequests.map((r) => [r.fileHeld, r.downloadUrl])).toEqual([[true, null], [false, null]])
    })
})
