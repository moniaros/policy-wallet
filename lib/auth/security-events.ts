import { headers } from "next/headers"

import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

/**
 * One row in the owner's «Πρόσφατη δραστηριότητα ασφαλείας». Password sign-ins
 * and resets left none, so someone else's looked like nothing had happened.
 * Best-effort: what it records has already happened. The same sign-in reported
 * twice within a minute is one row.
 */
export async function recordSecurityEvent(userId: string, eventType: "login_success" | "password_change"): Promise<void> {
    try {
        const h = await headers()
        const ipAddress = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown"
        const userAgent = h.get("user-agent")?.slice(0, 500) || "unknown"
        const row = { userId, eventType, ipAddress, userAgent }
        const repeat = await db.securityEvent.findFirst({ where: { ...row, createdAt: { gt: new Date(Date.now() - 60_000) } }, select: { id: true } })
        if (!repeat) await db.securityEvent.create({ data: row })
    } catch (error) {
        logger("warn", "Security event not recorded", { userId, eventType, error: error instanceof Error ? error.name : "unknown" })
    }
}
