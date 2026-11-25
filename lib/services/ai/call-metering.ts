/**
 * Metering for the schema-bound provider calls — including the ones that fail.
 *
 * A provider bills every response it returns, whether or not the JSON inside
 * it validates. Until Nov 2026 each service validated FIRST and metered after,
 * so a response that failed the schema (or that the SDK could not parse at all
 * — a loop cut off at the output ceiling) cost real money and wrote no
 * `token_usage` row. The production `cost_eur` figures therefore understated
 * spend by exactly the failures that cost the most, and nothing built on them —
 * the token budgets, the spend breaker — could see it
 * (docs/audits/platform-costs-2026-11-25.md A4).
 *
 * Two seams, used together by every provider's extract / gap / clarity method:
 *
 *   withFailureMetering(ctx, () => generateObject(...))
 *       — one attempt. An error that CARRIES usage (the SDK's
 *         NoObjectGeneratedError: the model answered, the answer was not an
 *         object) is metered as failed before it propagates.
 *   validateMetered(ctx, result.usage, () => validate(result.object))
 *       — the response is metered whatever the validation outcome: `ok` when it
 *         validates, failed when it throws.
 *
 * A failed response is recorded under `<operation>_failed` — the existing
 * column, no schema change — so it counts toward the user's budget and toward
 * SUM(cost_eur) like any other call, and can still be told apart.
 *
 * What this CANNOT meter: a call aborted by our own timeout. The provider may
 * keep generating (and billing) after the client hangs up, and no usage comes
 * back to record. The invoice-vs-`cost_eur` comparison in §7 of the audit is
 * the only way to see that remainder.
 */
import { logger } from "@/lib/logger"
import { trackTokenUsage } from "@/lib/token-tracking"
import type { OperationType } from "@/lib/token-utils"
import { parseUsage } from "./shared-utils"

export type MeteredOperation = "policy_analysis" | "gap_detection" | "policy_clarity"

export interface MeterContext {
    userId?: string
    policyId?: string
    operationType: MeteredOperation
    model: string
    provider: "gemini" | "openai" | "anthropic"
}

/** The operation type a failed response is recorded under. */
export function failedOperationType(operation: MeteredOperation): OperationType {
    return `${operation}_failed` as OperationType
}

/** Record one billed response. Never throws (trackTokenUsage logs its own failures). */
export async function meterCall(ctx: MeterContext, usage: unknown, outcome: "ok" | "failed"): Promise<void> {
    if (!ctx.userId || !usage) return
    const parsed = parseUsage(usage, ctx.model, ctx.provider)
    if (outcome === "failed" && parsed.inputTokens + parsed.outputTokens === 0) return
    await trackTokenUsage({
        userId: ctx.userId,
        operationType: outcome === "failed" ? failedOperationType(ctx.operationType) : ctx.operationType,
        policyId: ctx.policyId,
        inputTokens: parsed.inputTokens,
        outputTokens: parsed.outputTokens,
        model: ctx.model as any,
    })
}

/**
 * The usage an SDK error carries, when the model DID answer. Duck-typed rather
 * than `NoObjectGeneratedError.isInstance` so a test that stubs the `ai`
 * module, or a provider SDK that attaches usage the same way, is still read.
 */
export function usageCarriedBy(error: unknown): unknown | null {
    if (!error || typeof error !== "object") return null
    const usage = (error as { usage?: unknown }).usage
    return usage && typeof usage === "object" ? usage : null
}

/** One provider attempt; a billed answer that never became an object is metered as failed. */
export async function withFailureMetering<T>(ctx: MeterContext, attempt: () => Promise<T>): Promise<T> {
    try {
        return await attempt()
    } catch (error) {
        const usage = usageCarriedBy(error)
        if (usage) {
            await meterCall(ctx, usage, "failed")
            logger("warn", "Billed provider response produced no usable object", {
                operation: ctx.operationType,
                provider: ctx.provider,
                model: ctx.model,
                // "length" = the output cap cut the response (output-caps.ts).
                finishReason: (error as { finishReason?: unknown }).finishReason ?? null,
                // Thinking is billed as output; parseUsage keeps only the total.
                reasoningTokens: (usage as { outputTokenDetails?: { reasoningTokens?: unknown } }).outputTokenDetails?.reasoningTokens ?? null,
            })
        }
        throw error
    }
}

/** Meter the response, then hand back the validated value — or record it as failed and rethrow. */
export async function validateMetered<T>(ctx: MeterContext, usage: unknown, validate: () => T): Promise<T> {
    let value: T
    try {
        value = validate()
    } catch (error) {
        await meterCall(ctx, usage, "failed")
        throw error
    }
    await meterCall(ctx, usage, "ok")
    return value
}
