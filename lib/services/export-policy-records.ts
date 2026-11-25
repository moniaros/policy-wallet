/**
 * The policy half of the self-service data export (Art. 15 / Art. 20).
 *
 * Until Nov 2026 the export carried policy COLUMNS and document METADATA only
 * (journeys audit 2026-11-25, A14). It left out:
 *   - `acordData` — what was read from the documents: insured persons,
 *     beneficiaries, vehicle, coverages and, on health policies, health data.
 *     The bulk of what the product holds about the person.
 *   - the documents themselves.
 *
 * Both are here now.
 *
 *   - `extractedData` is the stored `acordData`, unchanged, except that a
 *     string the product would RENDER through the identity scrub is scrubbed
 *     the same way (`scrubRenderableText`): a placeholder such as
 *     `__PENDING_EXTRACTION__` or a test-fixture token is not data about the
 *     person, and the export must not present it as if it were. A string with
 *     neither is passed through byte for byte.
 *   - `documents[].downloadUrl` points at the EXISTING authorised document
 *     endpoint (`GET /api/v1/policies/{id}/documents/{docId}`), never at the
 *     private bucket. That endpoint re-checks access on every open and answers
 *     with a signed URL that lives `DOWNLOAD_SIGNED_URL_EXPIRY_SECONDS`, so the
 *     link in a file the person keeps cannot outlive their access, and needs no
 *     schema change or new token.
 *
 * Pure: no database, no I/O. compliance.service.ts selects the rows and calls
 * this; tests/unit/gdpr-data-export-routes.test.ts pins the shape.
 */
import { DOWNLOAD_SIGNED_URL_EXPIRY_SECONDS } from "@/lib/constants/time"
import {
    containsFixtureIdentifier,
    containsPlaceholderText,
    scrubRenderableText,
} from "@/lib/wallet/policy-identity"

function toIso(value: Date | null | undefined) {
    return value ? value.toISOString() : null
}

/** Deep copy of an extracted-data tree with only the strings that carry a placeholder or fixture token scrubbed. */
export function scrubExtractedData(value: unknown): unknown {
    if (typeof value === "string") {
        return containsPlaceholderText(value) || containsFixtureIdentifier(value) ? scrubRenderableText(value) : value
    }
    if (Array.isArray(value)) return value.map(scrubExtractedData)
    if (value && typeof value === "object") {
        const out: Record<string, unknown> = {}
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) out[key] = scrubExtractedData(child)
        return out
    }
    return value
}

/** The authorised, re-checking document endpoint — the only door to a stored document. */
export function documentDownloadUrl(origin: string, policyId: string, documentId: string): string {
    return `${origin.replace(/\/$/, "")}/api/v1/policies/${encodeURIComponent(policyId)}/documents/${encodeURIComponent(documentId)}`
}

/** How the document links behave — stated in the file, so a reader is not left to guess. */
export const DOCUMENT_DOWNLOAD_TERMS = {
    requiresSignIn: true,
    accessRecheckedOnEveryOpen: true,
    signedUrlExpiresAfterSeconds: DOWNLOAD_SIGNED_URL_EXPIRY_SECONDS,
} as const

export interface ExportablePolicyRow {
    id: string
    startDate: Date
    endDate: Date
    createdAt: Date
    updatedAt: Date
    acordData?: unknown
    documents: Array<{ id: string; uploadedAt: Date } & Record<string, unknown>>
    [key: string]: unknown
}

export function exportPolicyRecord(policy: ExportablePolicyRow, origin: string) {
    const { acordData, documents, ...columns } = policy
    return {
        ...columns,
        startDate: toIso(policy.startDate),
        endDate: toIso(policy.endDate),
        createdAt: toIso(policy.createdAt),
        updatedAt: toIso(policy.updatedAt),
        extractedData: acordData == null ? null : scrubExtractedData(acordData),
        documents: documents.map((doc) => ({
            ...doc,
            uploadedAt: toIso(doc.uploadedAt),
            downloadUrl: documentDownloadUrl(origin, policy.id, doc.id),
        })),
    }
}
