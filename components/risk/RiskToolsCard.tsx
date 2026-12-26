import Link from "next/link"
import { ArrowRight, ClipboardCheck, Gauge } from "lucide-react"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"

/** The way into the loss test and the risk plan from /protection. */
export function RiskToolsCard({ language }: { language: "el" | "en" }) {
    const copy = riskToolsCopy[language].entry
    const tools = [
        { href: "/protection/loss-test", title: copy.loss, lead: copy.lossLead, Icon: Gauge },
        { href: "/protection/plan", title: copy.plan, lead: copy.planLead, Icon: ClipboardCheck },
    ]
    return (
        <section aria-labelledby="risk-tools" className="space-y-3">
            <div>
                <h2 id="risk-tools" className="text-body-lg font-semibold leading-snug tracking-tight text-foreground">{copy.title}</h2>
                <p className="mt-1 text-caption leading-relaxed text-muted-foreground">{copy.lead}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                {tools.map(({ href, title, lead, Icon }) => (
                    <Link key={href} href={href} className="pw-card flex items-start gap-3 p-4">
                        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-foreground">{title}</span>
                            <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">{lead}</span>
                        </span>
                        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                ))}
            </div>
        </section>
    )
}
