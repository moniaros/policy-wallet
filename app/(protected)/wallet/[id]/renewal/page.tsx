export const runtime = "nodejs"

import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CalendarClock, ChevronRight, HelpCircle } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { PolicyPays, statedEvents } from "@/components/decisions/PolicyPays"
import { RenewalDecider } from "@/components/decisions/RenewalDecider"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { loadRenewal } from "@/lib/decisions/load"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { formatDate } from "@/lib/i18n/format"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { getPolicyAccess } from "@/lib/policy-access"
import { athensDate } from "@/lib/wellness/nudges"
import { rights } from "@/lib/review/service"

/** One renewal, decided: what ends, what the offers cost, and what was chosen. The owner's page only. */
export default async function RenewalDecisionPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const { dbUser } = await getAuthenticatedUser()
    const access = await getPolicyAccess(id, { id: dbUser.id, roles: dbUser.roles })
    if (!access.isOwner) notFound()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = decisionCopy[language].renewal
    const [page, permission] = await Promise.all([loadRenewal(dbUser.id, id, language), rights(dbUser.id)])
    if (!page) notFound()
    const { policy } = page
    const ends = (policy.days < 0 ? copy.ended : policy.days === 0 ? copy.endsToday : copy.endsIn)
        .replace("{date}", formatDate(policy.end, language)).replace("{days}", String(policy.days))
    const covered = statedEvents(page.facts, "yes").length > 0

    return (
        <WorkspacePage
            title={copy.title}
            measure="wide"
            lead={<><span className="font-semibold text-foreground">{policy.title}</span> · {ends}</>}
            back={<Link href={`/wallet/${policy.id}?section=dates#dates`} className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.back}</Link>}
        >
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
                <div className="min-w-0 space-y-4">
                    <RenewalDecider key={`${policy.end}:${page.decision?.choice ?? ""}`} page={{ policy, current: page.current, decision: page.decision, notice: page.notice }} today={athensDate()} />
                </div>
                <div className="min-w-0 space-y-4">
                    <section className="pw-card pw-pad" aria-labelledby="renewal-stakes">
                        <CardHead icon={CalendarClock} title={copy.stakes} id="renewal-stakes" />
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{covered ? copy.stakesLead : copy.stakesNone}</p>
                        {covered && <div className="mt-1"><PolicyPays facts={page.facts} language={language} only="yes" /></div>}
                    </section>
                    <section className="pw-card pw-pad" aria-labelledby="renewal-ask">
                        <CardHead icon={HelpCircle} title={copy.ask} id="renewal-ask" />
                        <p className="mt-2 text-sm text-muted-foreground">{copy.askLead}</p>
                        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground marker:text-primary dark:marker:text-mint">
                            {copy.questions.map((question) => <li key={question}>{question}</li>)}
                        </ul>
                        {permission.paid && (
                            <Link href={`/review?view=cost#policy-${policy.id}`} className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-mint">
                                {copy.history}<ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                        )}
                    </section>
                </div>
            </div>
        </WorkspacePage>
    )
}
