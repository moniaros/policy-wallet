import { notFound } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { canAgentUseFeature } from "@/lib/subscription-entitlements"
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"
import { reviewDocuments } from "@/lib/agent/portfolio-data"
import { compareTerms } from "@/lib/agent/renewal-review"
import { db } from "@/lib/db"
import { displayInsurerName, displayPersonName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { RenewalReport } from "./RenewalReport"

export const metadata = { robots: { index: false, follow: false } }

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles) || !await canAgentUseFeature(dbUser.id, "brandedReport")) notFound()
    const { id } = await params
    const policy = await db.policy.findFirst({
        where: { ...await visibleRenewalPolicies(dbUser), id },
        select: { policyNumber: true, insurerName: true, lineOfBusiness: true,
            coverageEndDate: true, documents: reviewDocuments },
    })
    if (!policy) notFound()
    const comparison = compareTerms(policy.documents, policy.policyNumber)
    if (!comparison.pair) notFound()
    const profile = await db.agentProfile.findUnique({
        where: { userId: dbUser.id },
        select: { agencyName: true, logoUrl: true, brandColor: true, website: true, phone: true },
    })
    return <RenewalReport comparison={comparison} prepared={new Date().toISOString()}
        number={displayPolicyNumber(policy.policyNumber)} insurer={displayInsurerName(policy.insurerName)}
        expiry={policy.coverageEndDate?.toISOString() ?? null} branch={policy.lineOfBusiness}
        brand={{
            agency: profile?.agencyName?.trim() || displayPersonName(dbUser.name) || "PolicyWallet",
            contact: [profile?.phone, profile?.website].filter(Boolean).join(" · "),
            logo: profile?.logoUrl?.startsWith("https://") ? profile.logoUrl : null,
            color: profile?.brandColor && /^#[0-9a-f]{6}$/i.test(profile.brandColor) ? profile.brandColor : "var(--primary)",
        }} />
}
