import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { EmergencyCalls } from "@/components/incident/EmergencyCalls"
import { IncidentIcon } from "@/components/incident/IncidentIcon"
import { SavedForOffline } from "@/components/incident/SavedForOffline"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import type { Incident } from "@/lib/incidents/catalogue"
import { arrangeIncidents } from "@/lib/incidents/guide"
import { loadIncidentPolicies } from "@/lib/incidents/load"

/**
 * «Έγινε κάτι;» — the page for the worst moment somebody opens this app.
 *
 * It used to be a flat list of every policy in the wallet, soonest expiry first, with
 * each policy's deadlines run together in one line: someone standing beside a crashed
 * car had to know which contract number was the car. The page now asks the only
 * question they can answer, and the answer picks the policy, the number and the steps.
 */
export default async function IncidentPage() {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)
    const copy = t.incident
    const { held, other } = arrangeIncidents(await loadIncidentPolicies(dbUser.id), language, new Date(), t.wallet.fromFamilyMember)

    const tile = (incident: Incident, note: string) => (
        <li key={incident.id} className="min-w-0">
            <Link
                href={`/incident/${incident.id}`}
                prefetch={false}
                className="pw-card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <span className="pw-card-chip shrink-0" aria-hidden="true">
                    <IncidentIcon id={incident.id} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <span className="block text-sm font-semibold leading-snug text-foreground">{incident.title[language]}</span>
                    <span className="block text-caption leading-snug text-muted-foreground">{note}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
        </li>
    )

    return (
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 pb-32 sm:px-6">
            <header>
                <h1 className="pw-holder-title">{copy.title}</h1>
                <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{copy.lead}</p>
            </header>
            <EmergencyCalls
                services={["any", "ambulance", "police", "fire"]}
                title={copy.dangerTitle}
                body={copy.dangerBody}
                copy={copy}
                language={language}
            />
            {held.length > 0 && (
                <section aria-labelledby="incident-held">
                    <h2 id="incident-held" className="text-title font-semibold text-foreground">{copy.heldTitle}</h2>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {held.map(({ incident, names }) => tile(incident, names.join(", ")))}
                    </ul>
                </section>
            )}
            <section aria-labelledby="incident-other">
                <h2 id="incident-other" className="text-title font-semibold text-foreground">
                    {held.length > 0 ? copy.otherTitle : copy.chooseTitle}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.otherLead}</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {other.map(({ incident }) => tile(incident, incident.hint[language]))}
                </ul>
            </section>
            <SavedForOffline policyIds={[...new Set(held.flatMap((row) => row.policyIds))]} copy={copy} />
        </div>
    )
}
