export const runtime = "nodejs"

import { redirect } from "next/navigation"
import { ExposureView } from "@/components/risk/ExposureView"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { pageTitle } from "@/lib/i18n/page-title"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { NO_AREA, areaName } from "@/lib/risk/exposure"
import { loadExposure } from "@/lib/risk/exposure-data"
import { PERILS } from "@/lib/risk/policy-facts"
import { athensDate } from "@/lib/wellness/nudges"

export const generateMetadata = pageTitle((t) => t.nav.exposure)

export default async function ExposurePage({ searchParams }: { searchParams: Promise<{ peril?: string; area?: string; code?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) redirect("/dashboard")
    const query = await searchParams
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = riskToolsCopy[language].exposure
    const { rows, truncated } = await loadExposure(dbUser.id, language)
    const area = typeof query.area === "string" && (query.area === NO_AREA || areaName(query.area, language)) ? query.area : ""
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-5 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <header>
                    <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
                    <p className="mt-2 max-w-prose text-sm text-muted-foreground">{copy.lead}</p>
                </header>
                <ExposureView rows={rows} truncated={truncated} today={athensDate(new Date())}
                    initial={{ peril: PERILS.find((p) => p === query.peril) ?? "earthquake", area, code: /^\d{1,5}$/.test(query.code ?? "") ? query.code! : "" }} />
            </div>
        </div>
    )
}
