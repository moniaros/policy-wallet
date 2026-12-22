"use client"

import { Analytics } from "@vercel/analytics/react"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { redactSensitiveQueryParams } from "@/lib/observability/sentry-scrub"

/** Reset links, invitations and addresses stay out of the page URLs we measure. */
const withoutCredentials = <T extends { url: string }>(event: T): T => ({ ...event, url: redactSensitiveQueryParams(event.url) })

export function VercelInsights() {
    return (
        <>
            <Analytics beforeSend={withoutCredentials} />
            <SpeedInsights beforeSend={withoutCredentials} />
        </>
    )
}
