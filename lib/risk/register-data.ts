import { CUSTOMER_IDENTITY_SIGNAL, isConsentedRelationship, presentCustomerIdentity } from "@/lib/agent-consent"
import { getAgentPolicyVisibilityWhere, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import { assembleRiskGraph, type RiskGraphPolicyInput } from "@/lib/services/risk-graph/service"
import { athensDate } from "@/lib/wellness/nudges"
import { DECISION_KIND, decisionSchema, entryKey } from "./decisions"
import { registerRow, type Register, type RegisterClient } from "./register"

/** Above this the page says it shows part of the book. */
export const REGISTER_LIMIT = 500

/**
 * Every client's risks in a handful of queries.
 *
 * The same gate as `readRiskInputs`, for many people at once: a living
 * relationship, the profile only after the client accepted, only the policies
 * this advisor may see, and only this advisor's own decisions.
 */
export async function loadRegister(agentUserId: string, language: "el" | "en", now = new Date()): Promise<Register> {
    const where = liveAgentRelationshipsWhere(agentUserId)
    const [relationships, total, visibility] = await Promise.all([
        db.customerRelationship.findMany({
            where,
            select: {
                policyholderUserId: true, agentUserId: true, activationStatus: true,
                customer: { select: { name: true, email: true, phoneNumber: true, ...CUSTOMER_IDENTITY_SIGNAL } },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: REGISTER_LIMIT,
        }),
        db.customerRelationship.count({ where }),
        getAgentPolicyVisibilityWhere(agentUserId),
    ])
    const ids = relationships.map((r) => r.policyholderUserId)
    const consented = relationships.filter((r) => isConsentedRelationship(r)).map((r) => r.policyholderUserId)
    const [profiles, policies, entries] = await Promise.all([
        db.policyholderProfile.findMany({ where: { userId: { in: consented } } }),
        db.policy.findMany({
            where: { ownerUserId: { in: ids }, status: { not: "deleted" }, ...visibility },
            select: { id: true, ownerUserId: true, nickname: true, policyNumber: true, lineOfBusiness: true, status: true, insurerName: true, startDate: true, endDate: true, acordData: true },
        }),
        db.reviewEntry.findMany({ where: { userId: agentUserId, kind: DECISION_KIND, recipientId: { in: ids } }, select: { key: true, details: true } }),
    ])
    const profileOf = new Map(profiles.map((p) => [p.userId, p]))
    const policiesOf = new Map<string, typeof policies>()
    for (const policy of policies) policiesOf.set(policy.ownerUserId, [...(policiesOf.get(policy.ownerUserId) ?? []), policy])
    const decisions = new Map(entries.flatMap((e) => {
        const parsed = decisionSchema.safeParse(e.details)
        return parsed.success ? [[e.key, parsed.data] as const] : []
    }))
    const today = athensDate(now)

    const register: Register = { clients: [], rows: [], names: {}, failed: 0, total }
    for (const relationship of relationships) {
        const id = relationship.policyholderUserId
        const own = policiesOf.get(id) ?? []
        try {
            const { assessments } = assembleRiskGraph(profileOf.get(id) ?? null, own as RiskGraphPolicyInput[])
            const rows = assessments.filter((a) => a.status !== "not_applicable").map((a) => {
                register.names[a.riskId] = a.name[language]
                return registerRow(id, a, decisions.get(entryKey(a.riskId, id, agentUserId)) ?? null, today)
            })
            const identity = presentCustomerIdentity(relationship, relationship.customer, own.length)
            const client: RegisterClient = {
                id, name: identity.name,
                phone: identity.identityVisible ? relationship.customer.phoneNumber : null,
                email: relationship.customer.email,
                shared: isConsentedRelationship(relationship),
            }
            register.clients.push(client)
            register.rows.push(...rows)
        } catch {
            register.failed += 1
        }
    }
    return register
}
