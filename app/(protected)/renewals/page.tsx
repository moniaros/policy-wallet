export const runtime = "nodejs"

import { pageTitle } from "@/lib/i18n/page-title"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getAgentRenewals, getRenewalStats } from "./actions"
import { RenewalsClient } from "./RenewalsClient"

import { renewalWindow } from "@/lib/intelligence/renewal-value"

export const generateMetadata = pageTitle((t) => t.nav.renewals)

export default async function RenewalsPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
    const horizon = renewalWindow((await searchParams)?.days)
    const timeframe = horizon ? String(horizon) as "7" | "15" | "30" | "60" | "90" : "all"
    await getAuthenticatedUser()

    const [renewals, stats] = await Promise.all([
        getAgentRenewals({ timeframe }),
        getRenewalStats(),
    ])

    return <RenewalsClient key={timeframe} initialTimeframe={timeframe} initialRenewals={renewals} stats={stats} />
}
