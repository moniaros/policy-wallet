export const runtime = "nodejs"

import { redirect } from "next/navigation"
import { BusinessTest } from "@/components/agent/BusinessTest"
import { loadBusiness } from "@/lib/agent/business-data"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { pageTitle } from "@/lib/i18n/page-title"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { athensDate } from "@/lib/wellness/nudges"

export const generateMetadata = pageTitle((t) => t.nav.businessTest)

/** What the advisor's own business leans on, and what is left when part of it goes. */
export default async function BusinessPage() {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) redirect("/dashboard")
    const copy = advisorRiskCopy[resolveUserLanguage(dbUser.preferredLanguage)].business
    const now = new Date()
    const { book, excluded, showsCommission, plans } = await loadBusiness(dbUser.id, now)
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-5 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <header>
                    <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
                    <p className="mt-2 max-w-prose text-sm text-muted-foreground">{copy.lead}</p>
                </header>
                <BusinessTest book={book} excluded={excluded} showsCommission={showsCommission} plans={plans} today={athensDate(now)} />
            </div>
        </div>
    )
}
