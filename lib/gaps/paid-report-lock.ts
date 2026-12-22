/**
 * The €3 report lock outside the policy page — the same decision that page takes
 * (`lockedGapIds`), over raw rows. Reads the owner's tier only when it matters:
 * a viewer who is not the owner always sees the full report.
 */
import { canReportFinding, readLiveGapRows } from "@/lib/gaps/gap-rows"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { computeReportUnlocked, dedupeGaps, lockedGapIds, withoutPaidProse } from "@/lib/wallet/gap-report"

interface FindingRow {
    id: string
    aiExplanationEl: string | null
    ruleInputs: unknown
    definition: { slug: string }
}

interface Row extends FindingRow {
    aiExplanation: string | null
    aiSuggestion: string | null
    aiSuggestionEl: string | null
}

/** One policy's rows → the ids whose explanation is not paid for. */
function lockedAmong(rows: FindingRow[], unlocked: boolean): Set<string> {
    return lockedGapIds(
        dedupeGaps(rows).map((row) => ({
            id: row.id,
            slug: row.normalizedSlug,
            reportable: canReportFinding(row),
            duplicateIds: row.duplicateIds,
        })),
        unlocked
    )
}

export async function lockUnpaidProse<T extends Row>(
    rows: T[],
    viewer: { userId: string; isOwner: boolean; reportUnlockedAt: Date | null }
): Promise<T[]> {
    if (!viewer.isOwner || viewer.reportUnlockedAt) return rows
    const { tier } = await resolveUserEntitlements(viewer.userId)
    const locked = lockedAmong(rows, computeReportUnlocked({ isOwner: true, tier, reportUnlockedAt: null }))
    return rows.map((row) => (locked.has(row.id) ? withoutPaidProse(row) : row))
}

/**
 * Every finding in an owner's wallet whose explanation they have not paid for.
 * For surfaces that carry findings of several policies at once: the lock is per
 * policy, so it cannot be decided from the rows one such surface happens to show.
 */
export async function ownerLockedGapIds(userId: string): Promise<Set<string>> {
    const { tier } = await resolveUserEntitlements(userId)
    if (computeReportUnlocked({ isOwner: true, tier, reportUnlockedAt: null })) return new Set()
    const rows = await readLiveGapRows({
        scope: "disclosed",
        where: { policy: { ownerUserId: userId, reportUnlockedAt: null } },
        select: { id: true, policyId: true, aiExplanationEl: true, ruleInputs: true, definition: { select: { slug: true } } },
    })
    const byPolicy = new Map<string, typeof rows>()
    for (const row of rows) {
        const policyId = row.policyId ?? row.id
        byPolicy.set(policyId, [...(byPolicy.get(policyId) ?? []), row])
    }
    return new Set([...byPolicy.values()].flatMap((own) => [...lockedAmong(own, false)]))
}
