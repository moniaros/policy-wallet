/**
 * Tell the account owner their password changed, and keep it in their security activity.
 *
 * The registry has declared this alert live, and never suppressible, since it
 * was written; the service that sent it was deleted and nothing noticed, so a
 * stolen session could set a new password in silence. Every path that sets a
 * password on an existing account calls this. Best-effort: the password has
 * already changed, and a failed alert must not report otherwise.
 */

import { recordSecurityEvent } from "@/lib/auth/security-events"
import { logger } from "@/lib/logger"
import { emit } from "@/lib/notifications/dispatch"
import { NOTIFICATION_EVENTS } from "@/lib/notifications/registry"

export async function alertPasswordChanged(userId: string): Promise<void> {
    await recordSecurityEvent(userId, "password_change")
    const { title, message } = NOTIFICATION_EVENTS.password_change.copy!
    try {
        await emit({ event: "password_change", userId, title, message })
    } catch (error) {
        logger("error", "Password-changed alert failed", { userId, error: error instanceof Error ? error.name : "unknown" })
    }
}
