export const runtime = "nodejs"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { RiskPlan } from "@/components/risk/RiskPlan"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { loadRiskWorkspace } from "@/lib/risk/workspace"
import { athensDate } from "@/lib/wellness/nudges"

export async function generateMetadata() {
    const { dbUser } = await getAuthenticatedUser()
    return { title: riskToolsCopy[resolveUserLanguage(dbUser.preferredLanguage)].plan.title }
}

export default async function RiskPlanPage() {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = riskToolsCopy[language].plan
    const now = new Date()
    const workspace = await loadRiskWorkspace(dbUser.id, language, undefined, now)
    return (
        <WorkspacePage title={copy.title} lead={copy.lead}
            back={<Link href="/protection" className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.back}</Link>}
            actions={<>
                <Link href="/protection/loss-test" className="pw-soft-button">{copy.loss}</Link>
                <Link href="/protection/plan/report" className="pw-soft-button">{copy.report}</Link>
            </>}>
            <RiskPlan workspace={workspace} today={athensDate(now)} profileHref="/protection#risk-profile-wizard" />
        </WorkspacePage>
    )
}
