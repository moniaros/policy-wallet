import { getInsurers, getInsuranceTypes } from "../actions"
import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { deepAnalysisAvailableFor, deepAnalysisPlanName } from "@/lib/wallet/analysis-state"

export default async function AddPolicyPage() {
    const { dbUser } = await getAuthenticatedUser()
    const [insurers, types, entitlements] = await Promise.all([
        getInsurers(),
        getInsuranceTypes(),
        resolveUserEntitlements(dbUser.id),
    ])

    return (
        <AddPolicyClient
            insurers={insurers}
            types={types}
            hasAiConsent={Boolean(dbUser.aiProcessingConsentVersion)}
            // The success screen's primary door depends on whether the deep
            // check can run at all for this person (A5) — the orchestrator's
            // own inputs, never a tier literal.
            deepAnalysisAvailable={deepAnalysisAvailableFor({ tier: entitlements.tier, roles: dbUser.roles })}
            deepAnalysisPlan={deepAnalysisPlanName()}
        />
    )
}
