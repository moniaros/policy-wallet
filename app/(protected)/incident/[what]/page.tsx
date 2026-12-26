import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ChevronRight, ClipboardList, MessageCircle } from "lucide-react"
import { EmergencyCalls } from "@/components/incident/EmergencyCalls"
import { IncidentIcon } from "@/components/incident/IncidentIcon"
import { IncidentPolicyCard } from "@/components/incident/IncidentPolicyCard"
import { DecisionLink } from "@/components/decisions/DecisionLink"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { findIncident } from "@/lib/incidents/catalogue"
import { describePolicy, policiesFor } from "@/lib/incidents/guide"
import { loadIncidentPolicies } from "@/lib/incidents/load"
import { rights } from "@/lib/review/service"
import { selectPremiumBearingPolicies } from "@/lib/wallet/premium-footprint"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"

/** Damage a household could also pay for itself. Injury to others, theft and fraud are always reported, so they are not here. */
const CLAIM_CHECKED: ReadonlySet<string> = new Set(["crash", "windscreen", "water", "fire", "natural-event", "hospital", "pet", "belongings"])

/** One incident: who to call, what the person's own policy says, and the first steps. */
export default async function IncidentGuidePage({ params }: { params: Promise<{ what: string }> }) {
    const incident = findIncident((await params).what)
    if (!incident) notFound()

    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)
    const copy = t.incident
    const [rows, catalogue, permission] = await Promise.all([
        loadIncidentPolicies(dbUser.id),
        loadCatalogueInsurers(),
        rights(dbUser.id),
    ])
    const { current, ended } = policiesFor(incident, rows, new Date())
    const view = (row: (typeof rows)[number]) =>
        describePolicy(incident, row, language, (name) => matchVerifiedCallCentre(catalogue, name))
    // The record belongs to the policy's owner, so a shared policy cannot start one.
    // The claim page lists what the review counts as active; a policy it leaves out would be a dead end.
    const mine = rows.filter((row) => row.ownerUserId === dbUser.id)
    const recordable = new Set(selectPremiumBearingPolicies(mine).policies.map((row) => row.id))
    const own = current.find((row) => recordable.has(row.id))

    const nextLink = "pw-card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"

    return (
        <div className="mx-auto w-full max-w-page-wide space-y-6 px-4 py-6 pb-32 sm:px-6 lg:px-8 lg:pt-8 [&>*]:max-w-5xl">
            <header>
                <Link
                    href="/incident"
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {copy.back}
                </Link>
                <h1 className="pw-holder-title mt-1 flex items-center gap-3">
                    <IncidentIcon id={incident.id} className="h-6 w-6 shrink-0 text-primary dark:text-mint" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{incident.title[language]}</span>
                </h1>
            </header>

            <EmergencyCalls
                services={incident.emergency}
                body={incident.emergencyWhen?.[language]}
                copy={copy}
                language={language}
            />

            <div className="grid items-start gap-6 lg:grid-cols-2">
                <section aria-labelledby="incident-call" className="min-w-0 space-y-3">
                    <h2 id="incident-call" className="text-title font-semibold text-foreground">{copy.whoToCall}</h2>
                    {current.length > 1 && <p className="text-sm text-muted-foreground">{copy.pickPolicy}</p>}
                    {current.map((row) => <IncidentPolicyCard key={row.id} policy={view(row)} folded={current.length > 1} t={t} language={language} />)}
                    {current.length === 0 && (
                        <div className="pw-card pw-pad">
                            <h3 className="text-body font-semibold text-foreground">{copy.noneTitle}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.noneBody}</p>
                            <Link href="/wallet/add" className="pw-soft-button mt-3">{copy.noneCta}</Link>
                        </div>
                    )}
                    {ended.length > 0 && (
                        <>
                            <h2 className="pt-2 text-title font-semibold text-foreground">{copy.endedTitle}</h2>
                            {ended.map((row) => <IncidentPolicyCard key={row.id} policy={view(row)} ended folded={current.length + ended.length > 1} t={t} language={language} />)}
                        </>
                    )}
                </section>

                <div className="min-w-0 space-y-6">
                    <section aria-labelledby="incident-steps" className="pw-card pw-pad">
                        <h2 id="incident-steps" className="text-title font-semibold text-foreground">{copy.stepsTitle}</h2>
                        <p className="mt-1 text-caption text-muted-foreground">{copy.stepsSource}</p>
                        <ol className="mt-4 space-y-4">
                            {incident.steps.map((step, index) => (
                                <li key={index} className="flex items-start gap-3">
                                    <span
                                        aria-hidden="true"
                                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-caption font-semibold tabular-nums text-primary-foreground"
                                    >
                                        {index + 1}
                                    </span>
                                    <p className="min-w-0 pt-0.5 text-sm leading-relaxed text-foreground">{step[language]}</p>
                                </li>
                            ))}
                        </ol>
                    </section>
                    <section aria-labelledby="incident-keep" className="pw-card pw-pad">
                        <h2 id="incident-keep" className="text-title font-semibold text-foreground">{copy.keepTitle}</h2>
                        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground marker:text-primary dark:marker:text-mint">
                            {incident.keep.map((item, index) => <li key={index}>{item[language]}</li>)}
                        </ul>
                    </section>
                    <section aria-labelledby="incident-next">
                        <h2 id="incident-next" className="text-title font-semibold text-foreground">{copy.nextTitle}</h2>
                        <ul className="mt-3 space-y-2">
                            {/* The record is a paid tool. Nobody is shown a price at this moment:
                                without the plan the row is simply not here. */}
                            {permission.paid && own && (
                                <li>
                                    <Link href={`/review?view=claim&policy=${own.id}&topic=${incident.record}`} className={nextLink}>
                                        <ClipboardList className="h-5 w-5 shrink-0 text-primary dark:text-mint" aria-hidden="true" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold text-foreground">{copy.record}</span>
                                            <span className="block text-caption text-muted-foreground">{copy.recordHint}</span>
                                        </span>
                                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    </Link>
                                </li>
                            )}
                            {own && CLAIM_CHECKED.has(incident.id) && (
                                <li><DecisionLink icon="claim" href={`/incident/claim-check?policy=${own.id}`} title={decisionCopy[language].claim.cta} lead={decisionCopy[language].claim.ctaLead} /></li>
                            )}
                            <li>
                                <Link href="/agent" className={nextLink}>
                                    <MessageCircle className="h-5 w-5 shrink-0 text-primary dark:text-mint" aria-hidden="true" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-foreground">{t.nav.myAgent}</span>
                                        <span className="block text-caption text-muted-foreground">{copy.advisorHint}</span>
                                    </span>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                </Link>
                            </li>
                        </ul>
                    </section>
                </div>
            </div>
        </div>
    )
}
