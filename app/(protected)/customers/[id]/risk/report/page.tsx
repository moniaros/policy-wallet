export const runtime = "nodejs"

import { notFound } from "next/navigation"
import { RiskReport } from "@/components/risk/RiskReport"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { db } from "@/lib/db"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { clientForRisk, loadRiskWorkspace } from "@/lib/risk/workspace"
import { canAgentUseFeature } from "@/lib/subscription-entitlements"
import { displayPersonName } from "@/lib/wallet/policy-identity"

export async function generateMetadata() {
    const { dbUser } = await getAuthenticatedUser()
    return { title: riskToolsCopy[resolveUserLanguage(dbUser.preferredLanguage)].report.title, robots: { index: false, follow: false } }
}

export default async function ClientRiskReportPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const { dbUser } = await getAuthenticatedUser()
    if (!id || !isAgentRole(dbUser.roles)) notFound()
    const name = await clientForRisk(dbUser.id, id)
    if (name === null) notFound()
    const [workspace, branded, profile] = await Promise.all([
        loadRiskWorkspace(id, resolveUserLanguage(dbUser.preferredLanguage), dbUser.id),
        // The agency's logo on a report is part of a paid plan; the report is not.
        canAgentUseFeature(dbUser.id, "brandedReport"),
        db.agentProfile.findUnique({ where: { userId: dbUser.id }, select: { agencyName: true, logoUrl: true, website: true, phone: true } }),
    ])
    return <RiskReport workspace={workspace} name={name} prepared={new Date().toISOString()} backHref={`/customers/${id}/risk`} forAdvisor
        brand={{
            agency: profile?.agencyName?.trim() || displayPersonName(dbUser.name) || "",
            contact: [profile?.phone, profile?.website].filter(Boolean).join(" · "),
            logo: branded && profile?.logoUrl?.startsWith("https://") ? profile.logoUrl : null,
        }} />
}
