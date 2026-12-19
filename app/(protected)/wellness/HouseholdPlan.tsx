import Link from "next/link"
import { CalendarDays } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatDate } from "@/lib/i18n/format"
import type { PreventionPolicy } from "@/lib/prevention/types"
import type { Household } from "./household"

const family = "/review?view=family"

export function HouseholdPlan({ household, policies, resetFilter }: { resetFilter: () => void; household: Household; policies: PreventionPolicy[] }) {
    const { language, t } = useLanguage()
    const c = t.prevention
    const { appointments, members } = household
    if (!household.family && !appointments.length) return null
    const byId = new Map(policies.map(p => [p.id, p]))
    return <section id="household-plan" className="pw-card pw-pad scroll-mt-24 text-sm [overflow-wrap:anywhere]" aria-labelledby="family-heading">
        <h2 className="flex items-center gap-2 text-title font-semibold" id="family-heading">
            <CalendarDays size={20} aria-hidden />{c.household}
        </h2>
        <ul className="mt-2 divide-y divide-border">
            {appointments.map(a => <li key={a.id}>
                <Link className="block min-h-11 py-3 hover:underline" href={a.policyId ? family + "#record-" + a.id : family}>
                    <span className="block text-caption text-muted-foreground">{formatDate(a.date, language)} · {a.shared ? c.sharedDate : c.privateDate}</span>
                    <strong>{[a.name, a.title].filter(Boolean).join(" · ")}</strong>
                    {a.policyId && <span className="block">{byId.get(a.policyId)?.label}</span>}
                </Link>
            </li>)}
        </ul>
        {!!members.length && <details>
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">{c.whoQualifies} ({members.length})</summary>
            <p className="text-muted-foreground">{c.confirmMember}</p>
            {members.map(m => {
                const policy = byId.get(m.policyId)!
                return <div key={m.id} className="mt-3 border-t border-border pt-3">
                    <Link className="font-semibold underline" href={family + "#record-" + m.id}>{m.name}{m.dependant && " · " + c.dependant}</Link>
                    <p className="text-caption">{policy.label}</p>
                    {!policy.items.length && <p className="mt-2">{c.none}</p>}
                    {policy.items.map(item => {
                        const term = item.terms.find(t => t.key === "beneficiaries")
                        return <a key={item.id} onClick={resetFilter} className="block min-h-11 py-2 hover:underline" href={"#" + item.id}>
                            <strong>{item.title[language] || item.title.en || item.title.el}</strong>
                            <span className="block">{term?.source?.verified && term.source.snippet && item.state === "documented" ? term.source.snippet : c.clarify}</span>
                        </a>
                    })}
                </div>
            })}
        </details>}
        <Link className="pw-soft-button mt-2 inline-flex" href={family}>{household.family ? c.manageFamily : c.viewCalendar}</Link>
    </section>
}
