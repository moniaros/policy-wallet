import { pageTitle } from "@/lib/i18n/page-title"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { getPlanCatalogFor } from "@/lib/pricing/plan-catalog"
import { buildPublicPricingContent } from "@/lib/pricing/pricing-view-model"
import { checkoutAvailabilityFor } from "@/lib/pricing/stripe-mode"
import { AgentPricingClient } from "./AgentPricingClient"

export const generateMetadata = pageTitle((t) => t.settings.nav.plan.label)

export default async function AgentPricingPage() {
    const { dbUser } = await getAuthenticatedUser()

    // Agent pricing is agent-only; send everyone else to the consumer pricing.
    if (getPrimaryRole(dbUser.roles) !== "agent") {
        redirect("/pricing")
    }

    const entitlements = await resolveAgentEntitlements(dbUser.id)

    // Live admin-managed prices by plan id — the client's literals are only
    // the render fallback.
    const catalog = await getPlanCatalogFor(dbUser)
    const prices = Object.fromEntries(
        catalog.filter((p) => p.planType === "agent").map((p) => [p.id, p.monthlyEur])
    )

    const { plans } = buildPublicPricingContent(catalog, checkoutAvailabilityFor(dbUser)).agent
    return <AgentPricingClient currentTier={entitlements.tier} prices={prices} plans={plans} />
}
