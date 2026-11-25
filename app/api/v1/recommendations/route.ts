import { createApiResponse, createApiError } from "@/lib/api-utils"
import { withApiGuard } from "@/lib/api-guard"
import {
    getActiveRecommendations,
    runGapEngine,
} from "@/lib/services/gap-engine"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"

/**
 * GET /api/v1/recommendations
 *
 * Returns prioritized coverage recommendations for the authenticated user.
 * Recommendations are generated from:
 * - Profile-based gap detection (risk profile vs portfolio)
 * - Policy-level gap instances (AI-detected per policy)
 *
 * Query params:
 *   ?refresh=true    — Re-run gap engine before returning results
 *
 * No model is reached from here. `?ai_insights=true` used to run the gap
 * engine's AI risk profile — a billable call with no token gate and no durable
 * cap (Family has unlimited `gapAnalysisPerDay`), reachable 20×/min per
 * instance, and rendered by NOTHING in the product. The parameter is gone, not
 * gated: a spend path with no consumer is pure exposure
 * (docs/audits/platform-costs-2026-11-25.md A5). The refresh is the
 * deterministic engine only.
 */
export const GET = withApiGuard(
    {
        auth: { mode: "user" },
        rateLimit: {
            limit: 20,
            windowMs: 60 * 1000,
            key: ({ auth }) =>
                `recommendations:${auth?.dbUser.id || "anonymous"}`,
        },
    },
    async ({ auth, req }) => {
        const userId = auth!.dbUser.id
        const url = new URL(req.url)
        const refresh = url.searchParams.get("refresh") === "true"

        if (refresh) {
            // H6: Gate refresh behind subscription check — gap engine bypasses the orchestrator token gate
            const entitlements = await resolveUserEntitlements(userId)
            if (entitlements.status !== "active") {
                return createApiError(
                    "SUBSCRIPTION_REQUIRED",
                    "An active subscription is required to refresh gap analysis",
                    402
                )
            }
            const dailyLimit = entitlements.limits.gapAnalysisPerDay
            if (dailyLimit !== null && dailyLimit <= 0) {
                return createApiError(
                    "LIMIT_REACHED",
                    "Daily gap analysis limit reached — upgrade your plan or try again tomorrow",
                    402
                )
            }

            const result = await runGapEngine(userId)
            return createApiResponse({
                recommendations: result.recommendations,
                total: result.recommendations.length,
                syncStats: result.syncStats,
            })
        }

        const recommendations = await getActiveRecommendations(userId)
        return createApiResponse({
            recommendations,
            total: recommendations.length,
        })
    }
)
