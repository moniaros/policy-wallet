/**
 * The owner's own word on a policy whose recorded end date has passed:
 * «δεν ανανεώθηκε» (journeys audit 2026-11-25, B2).
 *
 * The home's next-step banner asks «Έχετε ανανεωτήριο;» for every policy whose
 * end date has passed — including one the customer let lapse, cancelled, or
 * replaced with another insurer. Nothing let them answer «no», so the page's
 * one primary action could be held for ever by history, and the only way out
 * was to delete the record.
 *
 * Stored in `acordData.lifecycleNote` — no schema change, reversible, and read
 * by ONE predicate here so the home and the policy page agree. It is the
 * owner's statement, not a lifecycle state: the policy stays `expired` on every
 * surface (resolvePolicyLifecycle is untouched); only the banner that asks
 * about its renewal stands down.
 */

export const LIFECYCLE_NOTE_NOT_RENEWED = "not_renewed" as const

export interface LifecycleNote {
    kind: typeof LIFECYCLE_NOTE_NOT_RENEWED
    /** ISO timestamp of the owner's statement. */
    recordedAt: string
}

/** The owner's note, or null — tolerant of anything else stored under the key. */
export function readLifecycleNote(acordData: unknown): LifecycleNote | null {
    const note = (acordData as { lifecycleNote?: { kind?: unknown; recordedAt?: unknown } } | null | undefined)?.lifecycleNote
    if (!note || note.kind !== LIFECYCLE_NOTE_NOT_RENEWED || typeof note.recordedAt !== "string") return null
    return { kind: LIFECYCLE_NOTE_NOT_RENEWED, recordedAt: note.recordedAt }
}

/** Has the owner said this ended policy was not renewed? Then nothing asks whether it was. */
export function isMarkedNotRenewed(policy: { acordData?: unknown }): boolean {
    return readLifecycleNote(policy.acordData) !== null
}

/** acordData with the note set (or removed) — every other key kept as stored. */
export function withLifecycleNote(acordData: unknown, notRenewed: boolean, now: Date = new Date()): Record<string, unknown> {
    const rest = { ...((acordData as Record<string, unknown> | null) ?? {}) }
    delete rest.lifecycleNote
    if (!notRenewed) return rest
    const note: LifecycleNote = { kind: LIFECYCLE_NOTE_NOT_RENEWED, recordedAt: now.toISOString() }
    // The envelope root, written as a literal key (tests/unit/stored-acord-envelope.test.ts).
    return { ...rest, lifecycleNote: note }
}
