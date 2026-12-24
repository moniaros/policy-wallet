import { announceUpcomingCharges } from "@/lib/billing/subscription-notices"
import { requireApiUser } from "@/lib/api-auth"
import { createApiError, createApiResponse } from "@/lib/api-utils"
import { withJobRun } from "@/lib/jobs/run-record"
import { logger } from "@/lib/logger"
import { getBillingReconciliationSnapshot } from "@/lib/services/billing/reconciliation.service"

export async function POST(req: Request) {
    const cronSecret = process.env.CRON_SECRET
    const headerSecret = req.headers.get("x-cron-secret")
    const authHeader = req.headers.get("authorization")
    const bearerSecret = authHeader?.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length)
        : null

    const isCronAuthorized = Boolean(
        cronSecret &&
        (
            (headerSecret && headerSecret === cronSecret) ||
            (bearerSecret && bearerSecret === cronSecret)
        )
    )

    if (!isCronAuthorized) {
        const authCheck = await requireApiUser({ roles: ["admin"] })
        if ("error" in authCheck) return authCheck.error
    }

    try {
        // Recorded so the admin console can show that this ran, what it
        // did, and how long it took — and so an operator can pause it
        // without a redeploy.
        const { result, paused } = await withJobRun("billing-reconciliation", async () => {
            // Its own failures are counted and reported inside; the check below still runs.
            const upcoming = await announceUpcomingCharges().catch((error) => ({ sent: 0, failed: 1, error: String(error) }))
            const snapshot = await getBillingReconciliationSnapshot({ windowHours: 24, sampleLimit: 25 })

            logger("info", "Billing reconciliation job completed", {
                generatedAt: snapshot.generatedAt,
                needsAttention: snapshot.needsAttention,
                summary: snapshot.summary,
            })

            return createApiResponse({
                generated_at: snapshot.generatedAt,
                needs_attention: snapshot.needsAttention,
                upcoming_charges: upcoming,
                summary: snapshot.summary,
                provider_breakdown: snapshot.providerBreakdown,
            })
        })
        if (paused) return createApiResponse({ paused: true })
        // The wrapped body builds the route response; the wrapper only observes.
        return result!
    } catch (error) {
        logger("error", "Billing reconciliation job failed", { error })
        return createApiError("INTERNAL_ERROR", "Failed to run billing reconciliation job", 500, String(error))
    }
}
