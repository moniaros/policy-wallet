/**
 * Which gap definitions the model is asked to WORD.
 *
 * Rules decide a coverage gap; the model only describes one (CLAUDE.md). Until
 * Nov 2026 the order was backwards: the gap step asked the model for an
 * explanation and a suggestion for EVERY active definition of the branch, and
 * the rules decided afterwards, in persistence. Most of that prose described
 * gaps that never fired — paid for on every deep run, stored in
 * `resultJson.gapResults`, and read by nobody, because every reader of that
 * field looks prose up by a DECIDED slug (`decidedGapSlugs` or `GapInstance`
 * rows). platform-costs-2026-11-25 B3.
 *
 * Now the orchestrator runs `decideGapsForPolicy` first and sends the model
 * only what this returns; when it returns nothing, no call is made at all.
 * Persistence still decides again and remains the authority — a gap it decides
 * that has no prose here is written with its definition's own description,
 * which is the path a degraded prose step has always taken.
 */
import type { GapDefinitionForAI } from "@/lib/services/ai/ai-service.interface"

/**
 * The candidate definitions whose slug the rules decided, in candidate order,
 * each once. Never adds a definition the candidates do not hold: what the model
 * may word is bounded by the catalogue on both sides.
 *
 * `decided === null` means the rules could not be run at this point (the
 * definitions query failed). That is not "nothing fired": persistence will
 * still decide, so every candidate is returned and the words are not lost —
 * the pre-B3 cost, on an error path only.
 */
export function gapProseRequest(
    candidates: readonly GapDefinitionForAI[],
    decided: ReadonlyArray<{ slug: string }> | null
): GapDefinitionForAI[] {
    if (decided === null) return [...candidates]
    const wanted = new Set(decided.map((gap) => gap.slug))
    const seen = new Set<string>()
    return candidates.filter((candidate) => {
        if (!wanted.has(candidate.slug) || seen.has(candidate.slug)) return false
        seen.add(candidate.slug)
        return true
    })
}
