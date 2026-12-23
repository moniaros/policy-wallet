export const runtime = "nodejs"

import { pageTitle } from "@/lib/i18n/page-title"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getAgentRenewals, getRenewalStats } from "./actions"
import { canAgentUseFeature } from "@/lib/subscription-entitlements"
import { RenewalsClient } from "./RenewalsClient"

import { renewalWindow } from "@/lib/intelligence/renewal-value"

export const generateMetadata = pageTitle((t) => t.nav.renewals)

export default async function RenewalsPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
    const horizon = renewalWindow((await searchParams)?.days)
    const timeframe = horizon ? String(horizon) as "7" | "15" | "30" | "60" | "90" : "all"
    const { dbUser } = await getAuthenticatedUser()

    // The whole list: the filters run in the browser, so none of them waits.
    const [renewals, stats, canRemind] = await Promise.all([
        getAgentRenewals(),
        getRenewalStats(),
        canAgentUseFeature(dbUser.id, "renewalAutomation"),
    ])

    return <RenewalsClient key={timeframe} initialTimeframe={timeframe} initialRenewals={renewals} stats={stats} canRemind={canRemind} />
}
