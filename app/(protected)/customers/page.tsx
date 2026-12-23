export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { getCustomers } from "../agent/actions"
import { CustomersClient } from "./CustomersClient"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getAgentPortalData } from "@/lib/services/agent-portal.service"

export const generateMetadata = pageTitle((t) => t.nav.customers)

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ filter?: string | string[] }> }) {
    const { filter } = await searchParams
    const { dbUser } = await getAuthenticatedUser()

    const [customers, portal] = await Promise.all([
        getCustomers(),
        getAgentPortalData(dbUser.id),
    ])

    const enriched = customers.map((customer) => ({
        ...customer,
        intelligence: portal.intelligence[customer.id],
    }))

    return (
        <CustomersClient
            // A KPI tile links here with its own filter; the key applies it when
            // the reader is already on this page.
            key={typeof filter === "string" ? filter : "all"}
            customers={enriched}
            portalStats={portal.stats}
            initialFilter={typeof filter === "string" ? filter : undefined}
        />
    )
}
