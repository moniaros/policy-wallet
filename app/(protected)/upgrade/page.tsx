import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getUserUsageStats } from "@/lib/subscription-limits"
import { latestContract } from "@/lib/billing/latest-contract"
import { planBeingReplaced } from "@/lib/billing/plan-switch"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { PaymentFailedNotice } from "@/components/monetization/PaymentFailedNotice"
import { PlanSwitchNotice } from "@/components/monetization/PlanSwitchNotice"
import { UpgradeClient } from "./UpgradeClient"

const PLAN_IDS = { free: "ph-free", plus: "ph-plus", pro: "ph-pro" } as const

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const [{ tier, policies }, contract, current, { billing }] = await Promise.all([
        getUserUsageStats(dbUser.id),
        latestContract(dbUser.id, "policyholder"),
        planBeingReplaced(dbUser.id, "policyholder"),
        searchParams,
    ])
    const full = policies.limit !== null && policies.used >= policies.limit
    return (
        <UpgradeClient
            currentPlanId={PLAN_IDS[tier]}
            atCapacity={full ? policies.used : undefined}
            initialBilling={billing === "annual" ? "annual" : "monthly"}
            notice={contract?.status === "past_due"
                ? <PaymentFailedNotice contract={contract} language={language} />
                : <PlanSwitchNotice current={current} language={language} />}
        />
    )
}
