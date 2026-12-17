import { getInsurers, getInsuranceTypes } from "../actions"
import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { initialExtractionState } from "@/lib/ai-spend/initial-extraction"
import { db } from "@/lib/db"
import { canUserAddPolicy } from "@/lib/subscription-limits"
import { toPolicyCapacity } from "@/lib/wallet/policy-capacity"
import { ENDED_RELATIONSHIP_STATUSES } from "@/lib/agent-visibility"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { deepAnalysisAvailableFor, deepAnalysisPlanName } from "@/lib/wallet/analysis-state"

export default async function AddPolicyPage({ searchParams }: { searchParams: Promise<{ method?: string }> }) {
    const manual = (await searchParams).method === "manual"
    const { dbUser } = await getAuthenticatedUser()
    const [insurers, types, capacity, advisor, entitlements] = await Promise.all([
        getInsurers(),
        getInsuranceTypes(),
        // The plan's room, read with the SAME call createPolicy refuses on, so
        // the page can say «full» before a file is chosen (journeys audit B4).
        canUserAddPolicy(dbUser.id),
        // Whether there is an advisor to share with at all: a live
        // relationship by the visibility rule's own definition (B3).
        db.customerRelationship.findFirst({
            where: { policyholderUserId: dbUser.id, status: { notIn: [...ENDED_RELATIONSHIP_STATUSES] } },
            select: { id: true },
        }),
        resolveUserEntitlements(dbUser.id),
    ])

    return (
        <AddPolicyClient
            key={manual ? "manual" : "upload"}
            manual={manual}
            insurers={insurers}
            types={types}
            initialExtraction={entitlements.isPaid ? undefined : await initialExtractionState(dbUser.id, dbUser.trialAnalysisUsedAt)}
            hasAiConsent={Boolean(dbUser.aiProcessingConsentVersion)}
            policyCapacity={toPolicyCapacity(capacity)}
            hasAdvisor={Boolean(advisor)}
            // The success screen's primary door depends on whether the deep
            // check can run at all for this person (A5) — the orchestrator's
            // own inputs, never a tier literal.
            deepAnalysisAvailable={deepAnalysisAvailableFor({ tier: entitlements.tier, roles: dbUser.roles })}
            deepAnalysisPlan={deepAnalysisPlanName()}
        />
    )
}
