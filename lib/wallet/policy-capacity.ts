/**
 * The plan's room for policies, as an uploader states it BEFORE a file is
 * chosen.
 *
 * The limit used to be discovered after the work: on /wallet/add a person
 * picked a file, maybe consented to AI processing, submitted, and only then
 * met POLICY_LIMIT_REACHED; onboarding threw the limit message away and showed
 * a generic upload failure (journeys audit 2026-11-25, B4). The figures come
 * from `canUserAddPolicy` — the same count and the same limit the server
 * refuses on — resolved on the server and passed down, never recomputed here.
 *
 * CLIENT-SAFE: no imports.
 */

export interface PolicyCapacity {
    /** Policies the owner holds, as `canUserAddPolicy` counts them. */
    used: number
    /** The plan's ceiling; null = no ceiling. */
    limit: number | null
}

export type CapacityState =
    | { kind: "unlimited" }
    | { kind: "room"; used: number; limit: number; remaining: number }
    | { kind: "full"; used: number; limit: number }

/** `canUserAddPolicy`'s answer, in the shape the uploaders read. */
export function toPolicyCapacity(answer: { allowed: boolean; current?: number; limit?: number }): PolicyCapacity {
    if (answer.limit == null) return { used: answer.current ?? 0, limit: null }
    return { used: answer.current ?? answer.limit, limit: answer.limit }
}

export function capacityState(capacity: PolicyCapacity | null | undefined): CapacityState | null {
    if (!capacity) return null
    if (capacity.limit === null) return { kind: "unlimited" }
    const remaining = capacity.limit - capacity.used
    if (remaining <= 0) return { kind: "full", used: capacity.used, limit: capacity.limit }
    return { kind: "room", used: capacity.used, limit: capacity.limit, remaining }
}
