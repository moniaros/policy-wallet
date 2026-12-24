import { pageTitle } from "@/lib/i18n/page-title"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { getPlanCatalogFor } from "@/lib/pricing/plan-catalog"
import { buildPublicPricingContent } from "@/lib/pricing/pricing-view-model"
import { checkoutAvailabilityFor } from "@/lib/pricing/stripe-mode"
import { latestContract } from "@/lib/billing/latest-contract"
import { planBeingReplaced } from "@/lib/billing/plan-switch"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { PaymentFailedNotice } from "@/components/monetization/PaymentFailedNotice"
import { PlanSwitchNotice } from "@/components/monetization/PlanSwitchNotice"
import { AgentPricingClient } from "./AgentPricingClient"

export const generateMetadata = pageTitle((t) => t.settings.nav.plan.label)

export default async function AgentPricingPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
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
        catalog.filter((p) => p.planType === "agent").map((p) => [p.id, { monthly: p.monthlyEur, annual: p.effectiveAnnualEur }])
    )
    const billing = (await searchParams).billing === "annual" ? "annual" : "monthly"

    const { plans } = buildPublicPricingContent(catalog, checkoutAvailabilityFor(dbUser)).agent
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const [contract, current] = await Promise.all([latestContract(dbUser.id, "agent"), planBeingReplaced(dbUser.id, "agent")])
    const notice = contract?.status === "past_due"
        ? <PaymentFailedNotice contract={contract} language={language} />
        : <PlanSwitchNotice current={current} language={language} />
    return <AgentPricingClient currentTier={entitlements.tier} prices={prices} plans={plans} initialBilling={billing} notice={notice} />
}
