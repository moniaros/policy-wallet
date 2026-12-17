/**
 * Billing-period bounds tolerant of Stripe API-version drift: on our pinned
 * 2024-12-18.acacia they are top-level subscription fields; from API version
 * 2025-03-31 (SDK v18+ types) they live on the subscription items instead.
 */
export function extractSubscriptionPeriod(sub: unknown): { start: Date | null; end: Date | null; renews: boolean } {
    const s = sub as {
        cancel_at?: number | null
        cancel_at_period_end?: boolean
        current_period_start?: number
        current_period_end?: number
        items?: { data?: Array<{ current_period_start?: number; current_period_end?: number }> }
    }
    const start = s.current_period_start ?? s.items?.data?.[0]?.current_period_start
    const boundary = s.current_period_end ?? s.items?.data?.[0]?.current_period_end
    // A scheduled date can be set with cancel_at_period_end=false. A date
    // beyond this period still allows the intervening renewal to happen.
    const stop = typeof s.cancel_at === "number" && s.cancel_at > 0 ? s.cancel_at : null
    const endsThisPeriod = stop !== null && (boundary == null || stop <= boundary)
    const end = endsThisPeriod ? stop : boundary
    return {
        renews: !s.cancel_at_period_end && !endsThisPeriod,
        start: typeof start === "number" ? new Date(start * 1000) : null,
        end: typeof end === "number" ? new Date(end * 1000) : null,
    }
}
