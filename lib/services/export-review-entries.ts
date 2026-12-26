/**
 * The review-record part of the self-service data export (Art. 15 / Art. 20).
 *
 * The export is ONE JSON value: stored in a JSONB column (268 MB ceiling) and
 * returned in one response (a few MB on the host). Every attachment inlined as
 * base64 broke both — a handful of 2 MB receipts and the person could not get
 * any of their data. So files are inlined newest first up to a fixed budget;
 * the rest stay listed, each saying where it can be downloaded.
 *
 * Pure: no database. compliance.service.ts selects the rows and calls this.
 */

import { SUBJECT_KINDS } from "@/lib/risk/decisions"

/** Raw bytes of attachments carried inside the export itself (base64 adds a third). */
export const EXPORT_INLINE_ATTACHMENT_BYTES = 2_000_000

export const ATTACHMENT_IN_APP = {
    en: "Too large for this file. Download it in PolicyWallet, under Review › Saved records (/review).",
    el: "Πολύ μεγάλο για αυτό το αρχείο. Κατεβάστε το από το PolicyWallet, στις αποθηκευμένες καταγραφές του ελέγχου.",
} as const

interface OwnedEntry {
    kind: string
    details: unknown
    policyId: string | null
    createdAt: Date
    updatedAt: Date
    attachment: Uint8Array | null
    recipient: { name: string | null } | null
}

export function exportReviewEntries(entries: OwnedEntry[], budget = EXPORT_INLINE_ATTACHMENT_BYTES) {
    let left = budget
    return entries.map(({ attachment, recipient, ...entry }) => {
        const inline = !!attachment && attachment.byteLength <= left
        if (attachment && inline) left -= attachment.byteLength
        return {
            ...entry,
            // An advisor's own note about a client was shared with nobody.
            sharedWith: recipient && !SUBJECT_KINDS.includes(entry.kind) ? (recipient.name ?? "—") : null,
            ...(recipient && SUBJECT_KINDS.includes(entry.kind) ? { about: recipient.name ?? "—" } : {}),
            attachment: attachment && inline ? Buffer.from(attachment).toString("base64") : null,
            ...(attachment && !inline ? { attachmentBytes: attachment.byteLength, attachmentNote: ATTACHMENT_IN_APP } : {}),
        }
    })
}

/**
 * A record someone ELSE shared with this person. Only what is about, or was
 * written by, the person exporting: that the share exists and their own reply —
 * never the owner's note, evidence or name.
 *
 * An advisor's risk decision or figures are the exception: this person is what
 * they are ABOUT, so they are exported whole.
 */
export function exportReceivedReviewEntry(entry: { kind: string; details: unknown; createdAt: Date; updatedAt: Date }) {
    const details = (entry.details && typeof entry.details === "object" ? entry.details : {}) as Record<string, unknown>
    return {
        kind: entry.kind,
        ...(SUBJECT_KINDS.includes(entry.kind) ? { details } : {}),
        reply: typeof details.reply === "string" ? details.reply : null,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
    }
}
