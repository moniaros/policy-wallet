/**
 * A person who asked to delete their account is not marketed to.
 *
 * `deleteAccount` only OPENS a request (an operator reviews and executes it),
 * and until Nov 2026 nothing on the send path knew: the churn job — which
 * targets exactly the newly inactive — the drip and the weekly digest kept
 * writing «we miss you» to someone who had just asked to be erased (journeys
 * audit 2026-11-25, A15).
 *
 * The rule: while a deletion request is open, every NON-TRANSACTIONAL event is
 * withheld on every channel, recorded as `skipped: deletion_pending` like any
 * other honoured refusal. Transactional events still go — a payment failure or
 * a security notice is not something anyone consents away, and the person is
 * still a customer until the erasure runs. Nothing is stored for the switch:
 * it is DERIVED from the request, so withdrawing the request
 * (`cancelDeletionRequest`) restores the person's own settings exactly as they
 * were, and no setting can be left behind in the «off» position.
 *
 * Read by the dispatcher (`emit`, authoritative), its pre-filter
 * (`isChannelSuppressed`, which the churn/drip/digest jobs call before they
 * gather data) and the retry sweep (a row queued or failed BEFORE the request
 * must not be delivered after it). Guard: tests/unit/deletion-pending-suppresses-marketing.test.ts.
 */
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

/** Every status in which a request is still open — the same set the admin queue counts. */
export const OPEN_DELETION_REQUEST_STATUSES = ["requested", "in_review", "approved", "processing"] as const

/** Recorded on the row when an open deletion request withheld a send. */
export const SKIP_DELETION_PENDING = "deletion_pending"

/**
 * Does this person have an open deletion request? Never throws: an unreadable
 * table resolves to `false` (deliver), the same fail-open rule as the cadence
 * gate, so a transient read error cannot silence notifications with no row
 * recording why.
 */
export async function hasOpenDeletionRequest(userId: string): Promise<boolean> {
    try {
        const open = await db.deletionRequest.findFirst({
            where: { userId, status: { in: [...OPEN_DELETION_REQUEST_STATUSES] } },
            select: { id: true },
        })
        return Boolean(open)
    } catch (error) {
        logger("warn", "[notifications] deletion-request state unreadable; delivering", {
            userId,
            error: error instanceof Error ? error.message : String(error),
        })
        return false
    }
}
