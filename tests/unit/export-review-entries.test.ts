import { describe, expect, it } from "vitest"

import { ATTACHMENT_IN_APP, exportReceivedReviewEntry, exportReviewEntries } from "@/lib/services/export-review-entries"

const at = new Date("2026-12-01T10:00:00Z")
const row = (bytes: number | null, recipient: { name: string | null } | null = null) => ({
    kind: "receipt",
    details: { kind: "receipt" },
    policyId: "p1",
    createdAt: at,
    updatedAt: at,
    attachment: bytes === null ? null : new Uint8Array(bytes),
    recipient,
})

describe("review records in the data export", () => {
    it("inlines files up to the budget and says where to get the rest", () => {
        const [first, second, third, none] = exportReviewEntries([row(60), row(60), row(40), row(null)], 100)
        expect(first.attachment).toHaveLength(80)
        expect(second).toMatchObject({ attachment: null, attachmentBytes: 60, attachmentNote: ATTACHMENT_IN_APP })
        expect(third.attachment).not.toBeNull()
        expect(none).not.toHaveProperty("attachmentNote")
    })

    it("a full account stays small enough to be stored and downloaded", () => {
        const file = row(2_000_000)
        const size = JSON.stringify(exportReviewEntries(Array.from({ length: 600 }, () => file))).length
        expect(size).toBeLessThan(4_000_000)
    })

    it("names who a record is shared with", () => {
        expect(exportReviewEntries([row(null, { name: "Νίκος" })])[0].sharedWith).toBe("Νίκος")
        expect(exportReviewEntries([row(null)])[0].sharedWith).toBeNull()
    })

    it("a received record carries the person's own reply and nothing of the owner's", () => {
        const out = exportReceivedReviewEntry({
            kind: "packet",
            details: { note: "the owner's private note", reply: "Seen", file: "pdf" },
            createdAt: at,
            updatedAt: at,
        })
        expect(out).toEqual({ kind: "packet", reply: "Seen", createdAt: at, updatedAt: at })
    })
})
