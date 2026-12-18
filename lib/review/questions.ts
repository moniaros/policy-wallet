import type { UserEntitlements } from "@/types/subscription-entitlements"

// Only the owner's scenario follow-up has a separate Plus allowance. Zero disables it.
// Normal Q&A, grants and operator-configured positive limits retain their rules.
export function scenarioAllowance(
    e: UserEntitlements,
    owner: boolean,
    configured = process.env.PLUS_SCENARIO_DAILY_LIMIT,
) {
    if (!owner || !e.isPaid || e.tier !== "plus" || e.limits.interactiveQA) return 0
    const limit = Number(configured ?? 1)
    return Number.isInteger(limit) && limit >= 0 && limit <= 3 ? limit : 0
}
