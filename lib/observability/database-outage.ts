import * as Sentry from "@sentry/nextjs"

// Supavisor rejects the connection before any query runs. Keep one actionable
// incident across routes without sending the tenant identifier or SQL.
export function reportPoolerOutage(error: unknown, context: string): boolean {
    if (!(error instanceof Error) ||
        !/FATAL:\s*\(ENOTFOUND\) tenant\/user \S+ not found/i.test(error.message)) {
        return false
    }

    Sentry.captureMessage("Database pooler could not find the configured tenant", {
        level: "error",
        fingerprint: ["database-pooler-tenant-unavailable"],
        tags: { context },
    })
    return true
}
