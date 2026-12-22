/**
 * The €3 report lock for the JSON API — the same decision the policy page takes
 * (`lockedGapIds`), over raw rows. Reads the owner's tier only when it matters:
 * a viewer who is not the owner always sees the full report.
 */
import { canReportFinding } from "@/lib/gaps/gap-rows"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { computeReportUnlocked, dedupeGaps, lockedGapIds, withoutPaidProse } from "@/lib/wallet/gap-report"

interface Row {
    id: string
    aiExplanation: string | null
    aiExplanationEl: string | null
    aiSuggestion: string | null
    aiSuggestionEl: string | null
    ruleInputs: unknown
    definition: { slug: string }
}

export async function lockUnpaidProse<T extends Row>(
    rows: T[],
    viewer: { userId: string; isOwner: boolean; reportUnlockedAt: Date | null }
): Promise<T[]> {
    if (!viewer.isOwner || viewer.reportUnlockedAt) return rows
    const { tier } = await resolveUserEntitlements(viewer.userId)
    const unlocked = computeReportUnlocked({ isOwner: true, tier, reportUnlockedAt: viewer.reportUnlockedAt })
    const locked = lockedGapIds(
        dedupeGaps(rows).map((row) => ({
            id: row.id,
            slug: row.normalizedSlug,
            reportable: canReportFinding(row),
            duplicateIds: row.duplicateIds,
        })),
        unlocked
    )
    return rows.map((row) => (locked.has(row.id) ? withoutPaidProse(row) : row))
}
