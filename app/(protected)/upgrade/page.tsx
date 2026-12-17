import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getUserUsageStats } from "@/lib/subscription-limits"
import { UpgradeClient } from "./UpgradeClient"

const PLAN_IDS = { free: "ph-free", plus: "ph-plus", pro: "ph-pro" } as const

export default async function PricingPage() {
    const { dbUser } = await getAuthenticatedUser()
    const { tier, policies } = await getUserUsageStats(dbUser.id)
    const full = policies.limit !== null && policies.used >= policies.limit
    return <UpgradeClient currentPlanId={PLAN_IDS[tier]} atCapacity={full ? policies.used : undefined} />
}
