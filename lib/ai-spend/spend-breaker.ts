/**
 * Application-level AI spend breaker (docs/audits/platform-costs-2026-11-25.md A8).
 *
 * The only global stop used to be the provider's monthly spending cap, and it
 * fails CLOSED FOR EVERYONE: on 2026-08-21 the Gemini project hit it and every
 * customer's analysis was refused with a 429 until the month turned. This
 * breaker stops earlier and in a chosen order — the AI work nobody is paying
 * for goes first, so paying customers keep running.
 *
 * It reads SUM(token_usage.cost_eur) over the last 24 hours (indexed on
 * created_at), cached per instance for 60 seconds, and compares it with a
 * ceiling from AI_DAILY_SPEND_CEILING_EUR (default 30, in cost_eur's units —
 * USD list prices under an EUR label; see .env.example). Failed provider
 * responses are metered too (lib/services/ai/call-metering.ts), which is what
 * makes this sum mean something.
 *
 * Who is shed, at what fraction of the ceiling:
 *   free, agent_free  ≥ 70%   — no revenue behind the call
 *   plus              ≥ 85%   — paying, but on the basic path only
 *   pro (Family), agent_starter / agent_pro / agency — never
 *
 * A DB error reads as "unknown" and sheds nothing: the breaker is a cost
 * control, not an availability dependency, and the per-user caps still hold.
 */
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

export const DEFAULT_DAILY_SPEND_CEILING = 30
export const SPEND_WINDOW_MS = 24 * 60 * 60 * 1000
const CACHE_TTL_MS = 60_000

/** The fraction of the ceiling at which a tier's AI work is shed. Absent = never. */
export const SHED_FRACTION_BY_TIER: Readonly<Record<string, number>> = {
    free: 0.7,
    agent_free: 0.7,
    plus: 0.85,
}

export function dailySpendCeiling(raw: string | undefined = process.env.AI_DAILY_SPEND_CEILING_EUR): number {
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_SPEND_CEILING
}

let cached: { at: number; spend: number } | null = null

/** For tests: forget the cached sum. */
export function __resetSpendBreakerCache(): void {
    cached = null
}

/** SUM(cost_eur) over the last 24 hours, cached 60s per instance; null when it cannot be read. */
export async function recentAiSpend(now: Date = new Date()): Promise<number | null> {
    if (cached && now.getTime() - cached.at < CACHE_TTL_MS) return cached.spend
    try {
        const result = await db.tokenUsage.aggregate({
            _sum: { costEur: true },
            where: { createdAt: { gte: new Date(now.getTime() - SPEND_WINDOW_MS) } },
        })
        const spend = Number(result._sum.costEur ?? 0)
        cached = { at: now.getTime(), spend: Number.isFinite(spend) ? spend : 0 }
        return cached.spend
    } catch (error) {
        logger("warn", "AI spend breaker could not read recent spend — shedding nothing", {
            error: error instanceof Error ? error.message : String(error),
        })
        return null
    }
}

export interface SpendBreakerVerdict {
    shed: boolean
    spend: number | null
    ceiling: number
}

/** Should this tier's AI work be refused right now? */
export async function spendBreakerVerdict(tier: string, now: Date = new Date()): Promise<SpendBreakerVerdict> {
    const ceiling = dailySpendCeiling()
    const fraction = SHED_FRACTION_BY_TIER[tier]
    if (fraction === undefined) return { shed: false, spend: null, ceiling }
    const spend = await recentAiSpend(now)
    const shed = spend !== null && spend >= ceiling * fraction
    if (shed) {
        logger("warn", "AI spend breaker shedding work", { tier, spend, ceiling, fraction })
    }
    return { shed, spend, ceiling }
}
