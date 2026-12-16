import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { threadLabel } from "@/lib/insurance/content/thread-label"
import { POLICY_SHARED_THREAD } from "@/lib/insurance/content/agent-requests"

const mocks = vi.hoisted(() => ({
    findFirst: vi.fn(), sign: vi.fn(), upload: vi.fn(),
}))
vi.mock("@/lib/api-guard", () => ({ withApiGuard: (_: unknown, handler: unknown) => handler }))
vi.mock("@/lib/db", () => ({ db: { documentRequest: { findFirst: mocks.findFirst } } }))
vi.mock("@/lib/storage", () => ({ uploadFile: mocks.upload, deleteFile: vi.fn() }))
vi.mock("@/lib/notifications", () => ({ notifyCounterparty: vi.fn() }))
vi.mock("@/lib/supabase/storage-download", async importOriginal => ({
    ...await importOriginal<typeof import("@/lib/supabase/storage-download")>(),
    createSignedUrlForStoredObject: mocks.sign,
}))
import { GET, PATCH } from "@/app/api/v1/collaboration/document-requests/[id]/route"

const args = { auth: { dbUser: { id: "holder" } }, params: { id: "request1" } }
const source = "https://qa.example.com"
const file = "11111111-1111-1111-1111-111111111111.pdf"
const url = (folder: string) => source + "/storage/v1/object/public/uploads/" + folder + "/" + file
beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", source)
})
afterEach(() => { vi.unstubAllEnvs() })
describe("request responses", () => {
    it("scopes downloads to a participant in the active relationship and signs only the bound object", async () => {
        mocks.findFirst.mockResolvedValue({ uploadedDocumentUrl: url("requests/request1") })
        mocks.sign.mockResolvedValue("https://qa.example.com/signed")
        const response = await (GET as any)(args)
        expect(mocks.findFirst.mock.calls[0][0].where).toEqual({
            id: "request1", status: "uploaded",
            relationship: { status: "active", OR: [{ agentUserId: "holder" }, { policyholderUserId: "holder" }] },
        })
        expect(mocks.sign).toHaveBeenCalledWith(url("requests/request1"), 60, "document.pdf")
        expect(response.headers.get("cache-control")).toContain("no-store")
    })
    it.each([null, url("requests/another"), url("profile")])("does not sign unbound files", async value => {
        mocks.findFirst.mockResolvedValue(value ? { uploadedDocumentUrl: value } : null)
        expect((await (GET as any)(args)).status).toBe(404)
        expect(mocks.sign).not.toHaveBeenCalled()
    })
    it("requires fresh uploaded bytes, never a pasted object locator", async () => {
        mocks.findFirst.mockResolvedValue({ relationship: { agentUserId: "advisor" } })
        const req = new Request(source, { method: "PATCH", body: JSON.stringify({ uploadedDocumentUrl: url("profile") }) })
        expect((await (PATCH as any)({ ...args, req })).status).toBe(400)
        expect(mocks.upload).not.toHaveBeenCalled()
    })
    it("renders old system entries in the reader's language", () => {
        expect(threadLabel(POLICY_SHARED_THREAD.subject.el, "en")).toBe(POLICY_SHARED_THREAD.subject.en)
        expect(threadLabel("Document Request: policy_scan", "en")).toContain("Policy Document Scan")
        expect(threadLabel("Please review my policy", "el")).toBe("Please review my policy")
    })
})
