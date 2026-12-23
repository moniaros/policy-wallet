export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { PlanSection } from "@/components/settings/sections/PlanSection"
import { AgentPlanSection } from "@/components/settings/sections/AgentPlanSection"
import { getAgentPlanData, getPlanData } from "../data"

export const generateMetadata = pageTitle((t) => t.settings.nav.plan.label)

export default async function PlanSettingsPage({ searchParams }: {
    searchParams: Promise<{ withdrawal?: string }>
}) {
    // The sign-in return path preserves query parameters, but loses fragments.
    const [agentPlan, params] = await Promise.all([getAgentPlanData(), searchParams])
    const showWithdrawal = params.withdrawal === "1"
    if (agentPlan && !agentPlan.hasPersonalPlan && !showWithdrawal) return <AgentPlanSection data={agentPlan} />

    const data = await getPlanData()
    return (
        <>
            {agentPlan && <AgentPlanSection data={agentPlan} />}
            <PlanSection data={data} showWithdrawal={showWithdrawal} />
        </>
    )
}
