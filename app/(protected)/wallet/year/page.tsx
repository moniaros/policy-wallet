export const runtime = "nodejs"

import Link from "next/link"
import { ArrowLeft, CalendarDays, ChevronRight, ClipboardCheck } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { loadYear } from "@/lib/decisions/load"
import { isSettled } from "@/lib/decisions/records"
import { insuranceYear } from "@/lib/decisions/year"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { cn } from "@/lib/utils"
import { athensDate } from "@/lib/wellness/nudges"

/** The twelve months ahead: what ends, what it costs, and which renewal still waits for a decision. */
export default async function InsuranceYearPage() {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const { year: copy, renewal } = decisionCopy[language]
    const rows = await loadYear(dbUser.id, language)
    const year = insuranceYear(rows, athensDate())
    const money = (value: number, currency = year.currency) => formatCurrency(value, language, { currency, decimals: Number.isInteger(value) ? 0 : 2 })
    const monthName = (month: string) => new Intl.DateTimeFormat(language === "el" ? "el-GR" : "en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`))
    const most = Math.max(1, ...year.months.map((m) => m.total))
    const dated = rows.filter((row) => row.end)
    const facts = [
        { label: copy.total, lead: copy.totalLead, value: money(year.total) },
        { label: copy.perMonth, lead: copy.perMonthLead, value: money(Math.round(year.perMonth)) },
        ...(year.heaviest ? [{ label: copy.heaviest, lead: monthName(year.heaviest), value: money(most) }] : []),
    ]
    const back = (
        <Link href="/wallet" className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.back}
        </Link>
    )

    if (rows.length === 0) {
        return (
            <WorkspacePage title={copy.title} lead={copy.lead} back={back}>
                <section className="pw-card pw-pad">
                    <h2 className="text-body font-semibold text-foreground">{copy.empty}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.emptyLead}</p>
                    <Link href="/wallet/add" className="pw-primary-button mt-4">{copy.add}</Link>
                </section>
            </WorkspacePage>
        )
    }

    return (
        <WorkspacePage title={copy.title} lead={copy.lead} back={back} measure="wide">
            <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
                <section className="pw-card pw-pad min-w-0" aria-labelledby="year-months">
                    <CardHead icon={CalendarDays} title={copy.months} id="year-months" />
                    {year.total > 0 && (
                        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                            {facts.map((fact) => (
                                <div key={fact.label} className="min-w-0">
                                    <dt className="text-caption text-muted-foreground">{fact.label}</dt>
                                    <dd className="text-title font-semibold tabular-nums text-foreground">{fact.value}</dd>
                                    <dd className="text-caption leading-snug text-muted-foreground">{fact.lead}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    <ul className="mt-4 divide-y divide-border">
                        {year.months.map((month) => (
                            <li key={month.month} className="py-2.5">
                                <div className="flex items-baseline justify-between gap-3">
                                    <span className={cn("text-sm", month.payments.length ? "font-semibold text-foreground" : "text-muted-foreground")}>{monthName(month.month)}</span>
                                    <span className={cn("text-sm tabular-nums", month.total ? "font-semibold text-foreground" : "text-muted-foreground")}>
                                        {month.total ? money(month.total) : month.payments.length ? copy.noPrice : copy.nothingDue}
                                    </span>
                                </div>
                                {month.total > 0 && (
                                    <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                                        <span className="block h-full rounded-full bg-neutral-500 dark:bg-neutral-400" style={{ width: `${Math.max(2, (month.total / most) * 100)}%` }} />
                                    </span>
                                )}
                                {month.payments.map((payment) => (
                                    <p key={`${payment.policyId}-${payment.day}`} className="mt-1 text-caption leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                                        {formatDate(payment.day, language)} · {payment.title} · {payment.amount === null ? copy.noPrice : money(payment.amount, payment.currency)}
                                        {!payment.first && ` · ${copy.estimate}`}
                                    </p>
                                ))}
                            </li>
                        ))}
                    </ul>
                    <div className="mt-3 space-y-1 text-caption leading-relaxed text-muted-foreground">
                        {year.unpriced > 0 && <p>{copy.unpriced.replace("{count}", String(year.unpriced))}</p>}
                        {year.otherCurrency > 0 && <p>{copy.otherCurrency.replace("{count}", String(year.otherCurrency))}</p>}
                        <p>{copy.basis}</p>
                    </div>
                </section>

                <div className="min-w-0 space-y-4">
                    <section className="pw-card pw-pad" aria-labelledby="year-renewals">
                        <CardHead icon={ClipboardCheck} title={copy.renewals} id="year-renewals" />
                        <p className="mt-2 text-sm text-muted-foreground">{copy.renewalsLead}</p>
                        <ul className="mt-1 divide-y divide-border">
                            {dated.map((row) => {
                                const choice = row.decision?.choice ?? null
                                const near = row.days !== null && row.days <= 30
                                return (
                                    <li key={row.id}>
                                        <Link href={`/wallet/${row.id}/renewal`} className="group flex min-h-11 items-center gap-3 py-3">
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-sm font-semibold leading-snug text-foreground group-hover:underline [overflow-wrap:anywhere]">{row.title}</span>
                                                <span className="mt-0.5 block text-caption text-muted-foreground">
                                                    {[formatDate(row.end!, language), row.premium === null ? copy.noPrice : money(row.premium, row.currency)].join(" · ")}
                                                </span>
                                                <span className={cn("mt-1 inline-flex rounded-full px-2 py-0.5 text-caption font-semibold",
                                                    isSettled(choice) ? "bg-status-success-tint text-status-success" : near ? "bg-status-warning-tint text-status-warning" : "bg-muted text-muted-foreground")}>
                                                    {choice ? renewal.choices[choice].name : copy.undecided}
                                                </span>
                                            </span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                        </Link>
                                    </li>
                                )
                            })}
                        </ul>
                    </section>
                    {year.undated.length > 0 && (
                        <section className="pw-card pw-pad" aria-labelledby="year-undated">
                            <h2 id="year-undated" className="text-body font-semibold text-foreground">{copy.undated}</h2>
                            <p className="mt-1 text-sm text-muted-foreground">{copy.undatedLead}</p>
                            <ul className="mt-1 divide-y divide-border">
                                {year.undated.map((row) => (
                                    <li key={row.id}>
                                        <Link href={`/wallet/${row.id}/edit`} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm font-semibold text-foreground hover:underline">
                                            {row.title}<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            </div>
        </WorkspacePage>
    )
}
