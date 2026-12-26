import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { isPolicyCoverageActive } from "@/lib/policy-status"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { displayInsurerName, policyAssetIdentifier } from "@/lib/wallet/policy-identity"
import { policyTitle } from "@/lib/wallet/policy-title"
import { postcodeIn, type InsuredBuilding } from "./exposure"
import { policyFacts } from "./policy-facts"

/** Above this the page says it shows part of the book. */
export const EXPOSURE_LIMIT = 3000

/** The buildings in the policies this advisor may see, in force today. */
export async function loadExposure(agentUserId: string, language: "el" | "en", now = new Date()) {
    const visibility = await getAgentPolicyVisibilityWhere(agentUserId)
    const policies = await db.policy.findMany({
        where: { ...visibility, status: { not: "deleted" } },
        select: {
            id: true, ownerUserId: true, nickname: true, insurerName: true, policyNumber: true, lineOfBusiness: true,
            status: true, startDate: true, endDate: true, acordData: true,
        },
        orderBy: { id: "asc" },
        take: EXPOSURE_LIMIT + 1,
    })
    const truncated = policies.length > EXPOSURE_LIMIT
    const buildings = policies.slice(0, EXPOSURE_LIMIT).flatMap((policy) => {
        if (!isPolicyCoverageActive(policy, now)) return []
        const facts = policyFacts(policy)
        return facts.events.earthquake ? [{ policy, facts }] : []
    })
    const relationships = await db.customerRelationship.findMany({
        where: { ...liveAgentRelationshipsWhere(agentUserId), policyholderUserId: { in: [...new Set(buildings.map((b) => b.policy.ownerUserId))] } },
        select: {
            policyholderUserId: true, agentUserId: true, activationStatus: true,
            customer: { select: { name: true, email: true, phoneNumber: true, ...CUSTOMER_IDENTITY_SIGNAL } },
        },
    })
    const clients = new Map(relationships.map((r) => [r.policyholderUserId, r]))

    const rows = buildings.flatMap(({ policy, facts }): InsuredBuilding[] => {
        const relationship = clients.get(policy.ownerUserId)
        if (!relationship) return []
        // The advisor sees this policy, so the identity rule is met by it.
        const identity = presentCustomerIdentity(relationship, relationship.customer, 1)
        const address = (policy.acordData as { property?: { address?: unknown } } | null)?.property?.address
        return [{
            policyId: policy.id,
            clientId: policy.ownerUserId,
            client: identity.name,
            phone: identity.identityVisible ? relationship.customer.phoneNumber : null,
            email: relationship.customer.email,
            title: policyAssetIdentifier(policy) ?? policyTitle(policy, language).title,
            insurer: displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName) ?? "",
            postcode: postcodeIn(typeof address === "string" ? address : null),
            business: normalizeBranch(policy.lineOfBusiness).id === "business_property",
            sum: facts.insuredValue,
            rebuild: facts.rebuildCost,
            cover: { earthquake: facts.events.earthquake!.state, flood: facts.events.flood!.state, fire: facts.events.fire!.state },
        }]
    })
    return { rows, truncated }
}
