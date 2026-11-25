import { getInsurers, getInsuranceTypes } from "../actions"
import { AddPolicyClient } from "@/components/wallet/AddPolicyClient"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { canUserAddPolicy } from "@/lib/subscription-limits"
import { toPolicyCapacity } from "@/lib/wallet/policy-capacity"
import { ENDED_RELATIONSHIP_STATUSES } from "@/lib/agent-visibility"

export default async function AddPolicyPage() {
    const { dbUser } = await getAuthenticatedUser()
    const [insurers, types, capacity, advisor] = await Promise.all([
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
    ])

    return (
        <AddPolicyClient
            insurers={insurers}
            types={types}
            hasAiConsent={Boolean(dbUser.aiProcessingConsentVersion)}
            policyCapacity={toPolicyCapacity(capacity)}
            hasAdvisor={Boolean(advisor)}
        />
    )
}
