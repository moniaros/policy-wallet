export const runtime = "nodejs"

import { RiskReport } from "@/components/risk/RiskReport"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { loadRiskWorkspace } from "@/lib/risk/workspace"
import { displayPersonName } from "@/lib/wallet/policy-identity"

export async function generateMetadata() {
    const { dbUser } = await getAuthenticatedUser()
    return { title: riskToolsCopy[resolveUserLanguage(dbUser.preferredLanguage)].report.title, robots: { index: false, follow: false } }
}

export default async function OwnRiskReportPage() {
    const { dbUser } = await getAuthenticatedUser()
    const workspace = await loadRiskWorkspace(dbUser.id, resolveUserLanguage(dbUser.preferredLanguage))
    return <RiskReport workspace={workspace} name={displayPersonName(dbUser.name) || dbUser.email} brand={null} prepared={new Date().toISOString()} backHref="/protection/plan" forAdvisor={false} />
}
