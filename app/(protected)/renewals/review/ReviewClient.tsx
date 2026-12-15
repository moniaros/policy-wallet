"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowLeft, CheckCircle2, ChevronDown, FileText } from "lucide-react"
import { AiDisclaimer } from "@/components/ui/AiDisclaimer"
import { useLanguage } from "@/contexts/LanguageContext"
import type { compareTerms, reviewWindow } from "@/lib/agent/renewal-review"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import { normalizeBranch } from "@/lib/insurance/taxonomy"

type Period = ReturnType<typeof reviewWindow>
type Row = {
    id: string
    customerId: string
    customer: string
    number: string | null
    insurer: string
    branch: string
    expiry: string | null
    comparison: ReturnType<typeof compareTerms>
}
type Props = { rows: Row[]; page: number; pages: number; period: Period; counts: Record<Period, number> }

export function ReviewClient({ rows, page, pages, period, counts }: Props) {
    const { language } = useLanguage()
    const t = reviewCopy[language]
    const [filter, setFilter] = useState<"all" | "changes" | "evidence">("all")
    const views = {
        all: rows, changes: rows.filter(r => r.comparison.hasChanges),
        evidence: rows.filter(r => r.comparison.needsEvidence || !r.expiry),
    }
    const href = (key: Period, index = 1) => `/renewals/review?period=${key}&page=${index}`
    return <div className="pw-page-shell">
        <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
            <Link href="/renewals" className="inline-flex items-center gap-2 text-sm"><ArrowLeft size={16} />{t.back}</Link>
            <header>
                <h1 className="text-h3 font-semibold tracking-tight">{t.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>
            </header>
            <nav aria-label={t.expiry} className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {(["due", "unknown", "past", "later"] as const).map(key =>
                    <Link key={key} href={href(key)} prefetch={false} aria-current={key === period ? "page" : undefined}
                        className={`pw-card pw-pad text-sm hover:bg-muted ${key === period ? "outline-2 outline-primary" : ""}`}>
                        {t[key]}
                        <strong className="mt-1 flex items-center justify-between text-2xl tabular-nums">
                            {formatNumber(counts[key], language)}
                            {key === period && <CheckCircle2 size={20} className="text-primary" aria-hidden="true" />}
                        </strong>
                    </Link>)}
            </nav>
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t.pageFilters}</span>
                {(["all", "changes", "evidence"] as const).map(key =>
                    <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={key === filter}
                        className={key === filter ? "pw-primary-button pw-btn-sm" : "pw-soft-button"}>
                        {t[key]} ({views[key].length})
                    </button>)}
            </div>
            <div className="space-y-3">
                {views[filter].map(row => <PolicyReview key={row.id} row={row} />)}
                {!views[filter].length && <p role="status" className="pw-card pw-pad-roomy text-center">{t.empty}</p>}
            </div>
            {pages > 1 && <div className="flex items-center justify-center gap-3 text-sm">
                {page > 1 && <Link className="pw-soft-button" href={href(period, page - 1)}>{t.previous}</Link>}
                {t.page} {page} / {pages}
                {page < pages && <Link className="pw-soft-button" href={href(period, page + 1)}>{t.next}</Link>}
            </div>}
            <AiDisclaimer audience="agent" />
        </div>
    </div>
}

function PolicyReview({ row }: { row: Row }) {
    const { language } = useLanguage()
    const t = reviewCopy[language]
    const c = row.comparison
    const sources = [c.before, c.after]
    const amount = (n: number | null, currency?: string | null) => currency
        ? formatCurrency(n, language, { currency, decimals: 2 })
        : formatNumber(n, language, { maximumFractionDigits: 2 })
    const reason = c.ambiguous ? t.ambiguous : !c.pair ? t.needPair : c.delta === null ? t.basis : null
    return <details className="pw-card group text-sm">
        <summary className="flex cursor-pointer flex-wrap items-center gap-3 pw-pad">
            <div className="min-w-0 flex-auto basis-52 [overflow-wrap:anywhere]">
                <strong className="block">{row.customer || t.unnamed}</strong>
                {[row.insurer, normalizeBranch(row.branch).label[language], row.number].filter(Boolean).join(" · ")}
                <p className="text-muted-foreground">{t.expiry} · {row.expiry ? formatDate(row.expiry, language) : t.missing}</p>
            </div>
            <div className="space-y-1 tabular-nums">
                {c.delta !== null && <p className="font-semibold">{t.delta} {c.delta > 0 && "+"}{amount(c.delta, c.after?.currency)}
                    {c.percent !== null && ` (${formatNumber(c.percent, language, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" })})`}</p>}
                {!!c.changed.length && <p>{t.terms} · {c.changed.length}</p>}
                {(c.needsEvidence || !row.expiry) && <p className="font-medium text-muted-foreground">{t.evidence}</p>}
            </div>
            <span className="ml-auto inline-flex items-center gap-2 font-medium">{c.pair ? t.compare : t.verify}
                <ChevronDown size={16} className="group-open:rotate-180" /></span>
        </summary>
        <div className="space-y-3 border-t pw-pad">
            {reason && <p>{reason}</p>}
            {c.pair && !c.fields.length && <p>{t.noTerms}</p>}
            {c.hasChanges && <p>{t.check}</p>}
            {c.pair && c.partial && <p>{t.partial}</p>}
            {c.after && <table className="w-full table-fixed text-left text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">
                <thead><tr><th scope="col" className="p-2">{t.field}</th>
                    {sources.map((s, i) => <th scope="col" key={i} className="p-2 align-top">
                        {i ? t.after : t.before}
                        {s && <a className="mt-1 block font-normal underline" target="_blank" rel="noopener noreferrer"
                            href={`/api/v1/policies/${row.id}/documents/${s.id}`}>
                            <FileText size={14} className="mr-1 inline" />{s.date ? formatDate(s.date, language) : t.source}
                            {s.notice && <span className="block">{t.notice}</span>}
                        </a>}
                    </th>)}
                </tr></thead>
                <tbody>
                    {(["premium", "currency", "frequency", ...c.fields] as const).map(key => {
                        const changed = key === "premium" ? !!c.delta : key !== "frequency" && key !== "currency" && c.changed.includes(key)
                        return <tr key={key} className={changed ? "border-t bg-muted font-semibold" : "border-t"}>
                            <th className="p-2 font-medium" scope="row">{t[key]}</th>
                            {sources.map((s,i) => {
                                const value = !s ? null : key === "premium" ? amount(s.premium, s.currency)
                                    : key === "frequency" ? s.frequency && t[s.frequency]
                                    : key === "currency" ? s.currency : s.values[key]
                                return <td key={i} className="p-2">{typeof value === "boolean" ? value ? t.yes : t.no
                                    : typeof value === "number" ? amount(value) : value ?? "—"}</td>
                            })}
                        </tr>
                    })}
                </tbody>
            </table>}
            <p className="text-xs text-muted-foreground">{t.scope}</p>
            <Link href={`/customers/${row.customerId}/policy/${row.id}`} className="pw-soft-button">{t.open}</Link>
        </div>
    </details>
}
