export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { db } from "@/lib/db"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { getVisiblePolicyCountsByOwner } from "@/lib/agent-visibility"
import { OpportunitiesClient } from "./OpportunitiesClient"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"
import { opportunityTitle } from "@/lib/opportunity/title"

export const generateMetadata = pageTitle((t) => t.nav.opportunities)

export default async function OpportunitiesPage() {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)

    const opportunities = await db.opportunity.findMany({
        where: { ownerAgentUserId: dbUser.id },
        include: {
            relationship: {
                select: {
                    agentUserId: true,
                    activationStatus: true,
                    policyholderUserId: true,
                    // CUSTOMER_IDENTITY_SIGNAL: what the identity
                    // rule (lib/agent-consent) — never serialized to the client.
                    customer: {
                        select: { id: true, name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL }
                    }
                }
            },
            gapInstance: {
                include: {
                    definition: true
                }
            }
        },
        orderBy: { createdAt: 'desc' },
        // Safety bound — the client renders the full list, so cap the newest
        // page rather than streaming an unbounded book to the browser.
        take: 500,
    })

    // Identity-consent rule: an unconsented real account's name must not
    // render — the email (which the agent typed) stands in.
    const visibleCounts = await getVisiblePolicyCountsByOwner(
        dbUser.id,
        [...new Set(opportunities.map(o => o.relationship.policyholderUserId))]
    )

    // Score every open/contacted opportunity in one batched pass (was ~8
    // queries per opportunity, capped at 20; now a bounded set for all of them).
    const { scoreOpportunitiesBatch } = await import("@/lib/services/gap-engine/opportunity-scoring")
    let scores = new Map<string, { likelihood: string; score: number }>()
    const openOpps = opportunities.filter(o => o.status === "open" || o.status === "contacted")
    try {
        const scored = await scoreOpportunitiesBatch(openOpps.map(o => o.id))
        scores = new Map([...scored].map(([id, s]) => [id, { likelihood: s.likelihood, score: s.score }]))
    } catch {
        // Best-effort enrichment: scoring is non-critical. On failure every
        // opportunity simply renders unscored.
    }

    // The same entitlement that shows the pipeline's value on the dashboard.
    const showValue = (await resolveAgentEntitlements(dbUser.id)).limits.pipelineAnalytics

    const formattedOpportunities = opportunities.map(opp => {
        const scored = scores.get(opp.id)
        const identity = presentCustomerIdentity(
            opp.relationship,
            opp.relationship.customer,
            visibleCounts.get(opp.relationship.policyholderUserId) ?? 0
        )
        return {
            id: opp.id,
            customerName: identity.name,
            customerId: opp.relationship.policyholderUserId,
            // The no-email placeholder is not an address and must not read as one.
            customerEmail: isSyntheticNoEmailAddress(opp.relationship.customer.email) ? '' : opp.relationship.customer.email || '',
            title: opportunityTitle(opp.gapInstance?.definition?.slug, opp.lineOfBusiness, language),
            status: opp.status,
            severity: opp.gapInstance?.severity || 'medium',
            nextActionAt: opp.nextActionAt,
            notes: opp.notes,
            outcome: opp.outcome,
            policyId: opp.gapInstance?.policyId || null,
            estimatedCommission: showValue && Number(opp.estimatedCommission) > 0 ? Number(opp.estimatedCommission) : null,
            conversionLikelihood: (scored?.likelihood as "high" | "medium" | "low") || null,
            conversionScore: scored?.score ?? null,
            // MEDIC qualification (blueprint §F): sortable scalar beside the
            // sales-likelihood score + the snapshot for the modal scorecard.
            medicScore: opp.medicScore ?? null,
            medic: (opp.medic as import("@/lib/medic/types").MedicData | null) ?? null,
        }
    })

    return (
        <>
            <OpportunitiesClient initialOpportunities={formattedOpportunities} />
        </>
    )
}
