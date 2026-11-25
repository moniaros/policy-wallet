/**
 * Credential presence without the credential (PW-BRIDGE-01 A-01).
 *
 * The identity-twin rule (`lib/agent-consent.ts`) and the per-candidate AI
 * consent verdict (`deriveAiConsentState`) need one bit about an account: does
 * it hold a password credential at all. Until Sept 2026 eleven agent-facing
 * code paths answered that by SELECTing `users.password` — the hash itself —
 * into server components, service DTOs and, through props, a client component.
 * None rendered it; all of them loaded it. The column is null for every real
 * account (Supabase holds the credential), which made the load invisible and
 * pointless at once.
 *
 * This module is the ONE place that may read the column, and it reads it only
 * as `IS NOT NULL`. Everything else receives `hasPassword: boolean`. The guard
 * `tests/unit/password-column-never-loaded-outside-auth.test.ts` enumerates the
 * tree and fails on any other `password: true` select or raw read.
 */

import { Prisma } from "@prisma/client"

type RawQueryClient = {
    $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>
}

/** Ids among `userIds` whose account holds a password credential. Never the value. */
export async function passwordPresence(db: RawQueryClient, userIds: readonly string[]): Promise<Set<string>> {
    const ids = [...new Set(userIds)].filter((id) => typeof id === "string" && id.length > 0)
    if (ids.length === 0) return new Set()
    // Column names are the MAPPED ones (prisma/schema.prisma: User.id → "user_id", User.password → "password").
    const rows = await db.$queryRaw<{ id: string }[]>`
        SELECT "user_id" AS id FROM users WHERE "user_id" IN (${Prisma.join(ids)}) AND "password" IS NOT NULL
    `
    return new Set(rows.map((r) => r.id))
}

/** Convenience for a single account. */
export async function hasPasswordCredential(db: RawQueryClient, userId: string): Promise<boolean> {
    const present = await passwordPresence(db, [userId])
    return present.has(userId)
}

/** What says a person, not an advisor, is behind an account. */
export type ActivationSignals = {
    /** Credential PRESENCE (`passwordPresence`) — never the hash. */
    hasPassword: boolean
    emailVerified: Date | null
    lastActiveAt: Date | null
}

/**
 * The canonical activation check: has anyone ever USED this account as their
 * own? `password` is null for every real user (Supabase holds the credential),
 * so a check on password + emailVerified alone collapses to "email unverified"
 * under Supabase autoconfirm and reads a real, signed-in account as an
 * advisor-created placeholder. `lastActiveAt` is written on the first
 * authenticated page view (lib/auth-helpers.ts), which a placeholder never has.
 *
 * Callers: the agent's write into a customer account (addPolicyForCustomer),
 * the AI-consent attestation, and the signup / invite paths that must tell an
 * existing account apart from an unclaimed row.
 */
export function isActivatedAccount(signals: ActivationSignals): boolean {
    return signals.hasPassword || signals.emailVerified != null || signals.lastActiveAt != null
}

/**
 * Attach `hasPassword` to rows that carry a user id, from one presence query.
 * `idOf` names where the user id lives on the row (defaults to `row.id`).
 */
export async function withCredentialSignals<T>(
    db: RawQueryClient,
    rows: readonly T[],
    idOf: (row: T) => string = (row) => (row as unknown as { id: string }).id
): Promise<(T & { hasPassword: boolean })[]> {
    const present = await passwordPresence(db, rows.map(idOf))
    return rows.map((row) => ({ ...row, hasPassword: present.has(idOf(row)) }))
}
