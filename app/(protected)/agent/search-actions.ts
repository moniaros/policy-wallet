"use server"

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getAgentPolicyVisibilityWhere, getVisiblePolicyCountsByOwner, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"
import { displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { db } from "@/lib/db"
import type { CommandSearchItem } from "@/components/shell/CommandSearch"

/**
 * What an advisor can jump to from the top bar: their live clients, and the
 * policies they may see. Read when the field is first focused, never on every
 * page. The caller is the session; names follow the identity rule, so a person
 * who has not accepted this advisor appears as the address the advisor typed.
 */
export async function getAgentSearchItems(): Promise<CommandSearchItem[]> {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || !isAgentRole(auth.dbUser.roles)) return []
    const agentId = auth.dbUser.id
    const language = resolveUserLanguage(auth.dbUser.preferredLanguage)

    const live = liveAgentRelationshipsWhere(agentId)
    const [relationships, visibility] = await Promise.all([
        db.customerRelationship.findMany({
            where: live,
            select: {
                agentUserId: true,
                activationStatus: true,
                customer: { select: { id: true, name: true, email: true, phoneNumber: true, ...CUSTOMER_IDENTITY_SIGNAL } },
            },
            orderBy: { lastInteractionAt: "desc" },
        }),
        getAgentPolicyVisibilityWhere(agentId),
    ])
    const [counts, policies] = await Promise.all([
        getVisiblePolicyCountsByOwner(agentId, relationships.map((r) => r.customer.id)),
        db.policy.findMany({
            where: { AND: [visibility, { status: { not: "deleted" }, owner: { customerRelationshipsAsCustomer: { some: live } } }] },
            select: { id: true, ownerUserId: true, policyNumber: true, insurerName: true, lineOfBusiness: true },
            orderBy: { updatedAt: "desc" },
        }),
    ])

    const names = new Map<string, string>()
    const clients = relationships.map(({ customer, ...relationship }): CommandSearchItem => {
        const identity = presentCustomerIdentity(relationship, customer, counts.get(customer.id) ?? 0)
        names.set(customer.id, identity.name)
        const email = isSyntheticNoEmailAddress(customer.email) ? "" : customer.email
        const phone = identity.identityVisible ? customer.phoneNumber ?? "" : ""
        return {
            id: customer.id,
            title: identity.name,
            subtitle: [email !== identity.name ? email : "", phone].filter(Boolean).join(" · ") || undefined,
            href: `/customers/${customer.id}`,
            // A phone number is typed with and without its spaces and prefix.
            keywords: phone.replace(/\D/g, ""),
        }
    })
    const held = policies.map((policy): CommandSearchItem => {
        const branch = normalizeBranch(policy.lineOfBusiness)
        const number = displayPolicyNumber(policy.policyNumber)
        return {
            id: policy.id,
            title: names.get(policy.ownerUserId) ?? "",
            subtitle: [branch.label[language], displayInsurerName(policy.insurerName), number].filter(Boolean).join(" · "),
            href: `/customers/${policy.ownerUserId}/policy/${policy.id}`,
        }
    })
    return [...clients, ...held]
}
