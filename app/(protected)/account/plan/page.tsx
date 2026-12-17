export const runtime = 'nodejs'

import type { Metadata } from "next"
import { PlanSection } from "@/components/settings/sections/PlanSection"
import { getPlanData } from "../data"

export const metadata: Metadata = { title: "Plan & billing · Settings" }

export default async function PlanSettingsPage({ searchParams }: {
    searchParams: Promise<{ withdrawal?: string }>
}) {
    // The sign-in return path preserves query parameters, but loses fragments.
    const [data, params] = await Promise.all([getPlanData(), searchParams])
    return <PlanSection data={data} showWithdrawal={params.withdrawal === "1"} />
}
