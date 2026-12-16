"use client"

import Link from "next/link"
import { useLanguage } from "@/contexts/LanguageContext"
import { workflowCopy } from "@/lib/i18n/review-workflow"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import type { revenueProtection, portfolioDigest } from "@/lib/agent/portfolio"
import type { ReviewTask } from "@/lib/agent/review-tasks"

type Props = {
    preview: string
    suppressed: boolean
    digest: ReturnType<typeof portfolioDigest>
    revenue: ReturnType<typeof revenueProtection> | null
    labels: Record<string, string>
    pending: (ReviewTask & { late: boolean })[]
}
export function PortfolioOverview({ preview, suppressed, digest, revenue, labels, pending }: Props) {
    const { language } = useLanguage()
    const t = workflowCopy[language]
    const focus = (id: string) => "/renewals/review?focus=" + encodeURIComponent(id)
    return <div className="space-y-3 text-sm">
        <div className="grid gap-3 md:grid-cols-2">
            <details className="pw-card pw-pad">
                <summary className="cursor-pointer font-semibold">{t.digest}</summary>
                <dl className="my-3 space-y-2">
                    {([[t.due, digest.due], [t.soon, digest.urgent], [t.next, digest.followUps], [t.missing, digest.missing]] as const)
                        .map(([label, value]) => <div className="flex justify-between gap-3" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
                <p className="mb-2 text-xs text-muted-foreground">{suppressed ? t.off : t.monday}</p>
                <details className="mb-2">
                    <summary className="cursor-pointer underline">{t.emailPreview}</summary>
                    <iframe title={t.emailPreview} sandbox="" loading="lazy" srcDoc={preview} className="h-96 w-full border-0" />
                </details>
                <Link href="/account/notifications" className="underline">{t.preferences}</Link>
            </details>
            <details className="pw-card pw-pad" open={pending.some(p => p.late)}>
                <summary className="cursor-pointer font-semibold">{t.work} ({pending.length}) {pending.some(p => p.late) && " · " + t.late + " (" + pending.filter(p => p.late).length + ")"}</summary>
                <ul className="my-2 max-h-60 overflow-auto">
                    {pending.map(p => <li key={p.id} className="border-t py-2">
                        <Link prefetch={false} className="underline" href={focus(p.policyId)}>
                            {labels[p.policyId] || t.task} · {p.assignedToMe ? t.me : p.name || t.teammate}{p.due && " · " + formatDate(p.due, language)}
                            {p.late && " · " + t.late}
                        </Link>
                    </li>)}
                </ul>
                <Link href="/tasks" className="underline">{t.tasks}</Link>
            </details>
        </div>
        {!revenue ? <p className="text-xs text-muted-foreground">{t.upgrade} <Link className="underline" href="/agent/pricing">{t.plans}</Link></p>
            : <section className="pw-card pw-pad space-y-3">
                <div className="flex flex-wrap justify-between gap-2">
                    <h2 className="text-lg font-semibold">{t.title}</h2>
                    <Link href="/commissions" className="underline">{t.rates}</Link>
                </div>
                <p>{t.horizon}</p>
                {!revenue.totals.length && <p className="text-muted-foreground">{t.noMoney}</p>}
                {revenue.totals.map(group => {
                    const money = (value: number) => formatCurrency(value, language, { currency: group.currency, decimals: 2 })
                    return <div key={group.currency} className="space-y-2">
                        <dl className="grid gap-2 sm:grid-cols-3">
                            {([[t.premium, group.premium], [t.commission, group.commission], [t.urgent, group.urgent]] as const)
                                .map(([label, value]) => <div key={label} className="pw-subcard p-3">
                                    <dt className="text-xs text-muted-foreground">{label}</dt>
                                    <dd className="text-lg font-semibold tabular-nums">{money(value)}</dd>
                                </div>)}
                        </dl>
                        <details>
                            <summary className="cursor-pointer font-medium">{t.priority} · {group.currency}</summary>
                            {group.top.map(item => <Link prefetch={false} key={item.id} href={focus(item.id)}
                                className="flex flex-wrap justify-between gap-2 border-b py-2 underline">
                                <span>{labels[item.id] || t.task}</span>{money(item.commission)}
                            </Link>)}
                        </details>
                    </div>
                })}
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t pt-3">
                    <strong>{t.retention} · {formatNumber(revenue.retention, language)}{revenue.retention !== null && "%"}</strong>
                    <span>{t.renewed} {revenue.renewed}</span><span>{t.lost} {revenue.lost}</span>
                </div>
                <p className="text-xs text-muted-foreground">{t.calculation} {t.excluded} · {revenue.excluded}</p>
            </section>}
    </div>
}
