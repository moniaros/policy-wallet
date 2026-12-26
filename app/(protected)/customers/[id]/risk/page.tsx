export const runtime = "nodejs"

import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { ClientMeetingView } from "@/components/risk/ClientMeetingView"
import { LossTest } from "@/components/risk/LossTest"
import { RiskPlan } from "@/components/risk/RiskPlan"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { meetingAgenda } from "@/lib/risk/meeting"
import { loadMeetings } from "@/lib/risk/meeting-data"
import { clientForRisk, loadRiskWorkspace } from "@/lib/risk/workspace"
import { athensDate } from "@/lib/wellness/nudges"

export async function generateMetadata() {
    const { dbUser } = await getAuthenticatedUser()
    return { title: riskToolsCopy[resolveUserLanguage(dbUser.preferredLanguage)].client.title }
}

/** One client's plan, loss test and meeting. The relationship, the consent and the visible policies are checked in the loader. */
export default async function ClientRiskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
    const [{ id }, { view }] = await Promise.all([params, searchParams])
    const { dbUser } = await getAuthenticatedUser()
    if (!id || !isAgentRole(dbUser.roles)) notFound()
    const name = await clientForRisk(dbUser.id, id)
    if (name === null) notFound()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = riskToolsCopy[language]
    const now = new Date()
    const workspace = await loadRiskWorkspace(id, language, dbUser.id, now)
    const loss = view === "loss"
    const meeting = view === "meeting" ? await loadMeetings(dbUser.id, id) : null
    const advisor = advisorRiskCopy[language].meeting
    const today = athensDate(now)
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-5 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <header>
                    <Link href={`/customers/${id}`} className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.client.back}</Link>
                    <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{copy.client.title}: {name}</h1>
                    <p className="mt-2 max-w-prose text-sm text-muted-foreground">{loss ? copy.loss.lead : meeting ? advisor.lead : copy.plan.lead}</p>
                </header>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <nav aria-label={copy.client.views} className="pw-segmented">
                        <Link href={`/customers/${id}/risk`} aria-current={loss || meeting ? undefined : "page"} className="pw-segment min-h-11 px-4">{copy.client.plan}</Link>
                        <Link href={`/customers/${id}/risk?view=loss`} aria-current={loss ? "page" : undefined} className="pw-segment min-h-11 px-4">{copy.client.loss}</Link>
                        <Link href={`/customers/${id}/risk?view=meeting`} aria-current={meeting ? "page" : undefined} className="pw-segment min-h-11 px-4">{advisor.tab}</Link>
                    </nav>
                    <Link href={`/customers/${id}/risk/report`} className="pw-soft-button">{copy.client.report}</Link>
                </div>
                {!workspace.profileShared && <p role="status" className="pw-subcard p-3.5 text-sm text-muted-foreground">{copy.client.notShared}</p>}
                {loss
                    ? <LossTest workspace={workspace} customerId={id} policyHref={`/customers/${id}/policy/`} />
                    : meeting
                        ? <ClientMeetingView agenda={meetingAgenda(workspace, today, now)} meetings={meeting.meetings} tasks={meeting.tasks} customerId={id} name={name} today={today} />
                        : <RiskPlan workspace={workspace} customerId={id} today={today} />}
            </div>
        </div>
    )
}
