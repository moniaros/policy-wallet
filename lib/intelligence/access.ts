import "server-only"
import { z } from "zod"

// Honour pre-existing individually invoiced seats until their paid term ends.
// Auth's admin-managed app_metadata is read by auth.getUser() on this request.
// Never authorize from a cached JWT, user_metadata, query string or a CRM plan.
const paidSeat = z.object({
    accountId: z.string().min(1),
    status: z.literal("paid"),
    receiptRef: z.string().trim().min(1),
    startsAt: z.iso.datetime(),
    paidThrough: z.iso.datetime(),
})

export function hasPaidIntelligenceSeat(
    identity: { app_metadata?: Record<string, unknown> } | null | undefined,
    accountId: string,
    now = Date.now(),
): boolean {
    const seat = paidSeat.safeParse(identity?.app_metadata?.insurance_intelligence)
    if (!seat.success || seat.data.accountId !== accountId) return false
    return Date.parse(seat.data.startsAt) <= now && now < Date.parse(seat.data.paidThrough)
}
