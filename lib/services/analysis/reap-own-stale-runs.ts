import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

/**
 * How long a run's execution lease may have been expired before a read path
 * calls its executor dead. Two minutes: well past the lease's own heartbeat
 * interval, so a live run is never reaped from under its executor.
 */
export const OWN_STALE_RUN_GRACE_MS = 2 * 60 * 1000

/**
 * Self-heal the caller's OWN stuck analyses, on the surface they are looking at.
 *
 * An `analyzing` policy whose run's executor died (a platform timeout, a
 * killed function — the lease expired and nothing resumed it) stays
 * `analyzing` until something reaps the run. In production, without a queue
 * redelivery, that was /wallet's render and the daily reap-stale-analyses
 * cron — the home was read-only and never did, so a person who landed on the
 * home after an onboarding run died saw «αναλύεται» for up to a day (journeys
 * audit 2026-11-25, B13).
 *
 * Scoped to policies the person OWNS and that are `analyzing` right now — the
 * id list a caller passes is intersected with that, never trusted — and
 * bounded (five runs). A no-op, one indexed query, while every live run's
 * heartbeat keeps its lease fresh. Best-effort: it never throws, so a reap
 * hiccup cannot break the page that called it.
 *
 * @returns how many runs were reaped (the caller re-reads when > 0).
 */
export async function reapOwnStaleRuns(ownerUserId: string, policyIds?: string[]): Promise<number> {
    if (policyIds && policyIds.length === 0) return 0
    try {
        const analyzing = await db.policy.findMany({
            where: {
                ownerUserId,
                status: "analyzing",
                ...(policyIds ? { id: { in: policyIds } } : {}),
            },
            select: { id: true },
            take: 20,
        })
        if (analyzing.length === 0) return 0
        const { PolicyAnalysisOrchestratorService } = await import(
            "@/lib/services/analysis/policy-analysis-orchestrator.service"
        )
        const { reaped } = await new PolicyAnalysisOrchestratorService().reapStaleRuns({
            graceMs: OWN_STALE_RUN_GRACE_MS,
            limit: 5,
            policyIds: analyzing.map((policy) => policy.id),
        })
        return reaped
    } catch (error) {
        logger("warn", "Own stale-run reap failed; the page renders without it", {
            error: error instanceof Error ? error.message : String(error),
        })
        return 0
    }
}
