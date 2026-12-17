"use client"

import Link from "next/link"
import { type ReactNode, useState } from "react"
import { ArrowLeft, CheckCircle2, ChevronDown } from "lucide-react"
import { AiDisclaimer } from "@/components/ui/AiDisclaimer"
import { useLanguage } from "@/contexts/LanguageContext"
import type { compareTerms, reviewWindow } from "@/lib/agent/renewal-review"
import { Comparison } from "@/components/wallet/policy-detail/RenewalComparison"
import { ReviewControls, type Workflow } from "./ReviewControls"
import { workflowCopy } from "@/lib/i18n/review-workflow"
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
    workflow?: Workflow
    comparison: ReturnType<typeof compareTerms>
}
type Props = { focused?: boolean; children?: ReactNode; rows: Row[]; page: number; pages: number; period: Period; counts: Record<Period, number> }

export function ReviewClient({ children, focused, rows, page, pages, period, counts }: Props) {
    const { language } = useLanguage()
    const t = reviewCopy[language]
    const w = workflowCopy[language]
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
            {children}
            {focused ? <Link className="pw-soft-button" href="/renewals/review">{w.back}</Link> : <>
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
            </>}
            <div className="space-y-3">
                {views[filter].map(row => <PolicyReview key={row.id} row={row} focused={focused} />)}
                {!views[filter].length && <p role="status" className="pw-card pw-pad-roomy text-center">{focused ? w.empty : t.empty}</p>}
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

function PolicyReview({ row, focused }: { row: Row; focused?: boolean }) {
    const { language } = useLanguage()
    const t = reviewCopy[language]
    const c = row.comparison
    const w = workflowCopy[language]
    const amount = (n: number | null, currency?: string | null) => currency
        ? formatCurrency(n, language, { currency, decimals: 2 })
        : formatNumber(n, language, { maximumFractionDigits: 2 })
    return <details open={focused} className="pw-card group text-sm">
        <summary className="flex cursor-pointer flex-wrap items-center gap-3 pw-pad">
            <div className="min-w-0 flex-auto basis-52 [overflow-wrap:anywhere]">
                <strong className="block">{row.customer || t.unnamed}</strong>
                {[row.insurer, normalizeBranch(row.branch).label[language], row.number].filter(Boolean).join(" · ")}
                <p className="text-muted-foreground">{t.expiry} · {row.expiry ? formatDate(row.expiry, language) : t.missing}</p>
            </div>
            <div className="space-y-1 tabular-nums">
                {c.delta !== null && <p className="font-semibold">{t.delta} {c.delta > 0 && "+"}{amount(c.delta, c.after?.currency)}
                    {c.percent !== null && ` (${formatNumber(c.percent, language, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" })})`}</p>}
                {(c.changed.length + c.basisChanges.length > 0) && <p>{t.terms} · {c.changed.length + c.basisChanges.length}</p>}
                {!!row.workflow?.tasks.length && <p className="font-semibold">{row.workflow.tasks.every(task => task.done) ? w.reviewed : w.pending}</p>}
                {(c.needsEvidence || !row.expiry) && <p className="font-medium text-muted-foreground">{t.evidence}</p>}
            </div>
            <span className="ml-auto inline-flex items-center gap-2 font-medium">{c.pair ? t.compare : t.verify}
                <ChevronDown size={16} className="group-open:rotate-180" /></span>
        </summary>
        <div className="space-y-3 border-t pw-pad">
            <Comparison comparison={c} policyId={row.id} />
            {row.workflow && <ReviewControls workflow={row.workflow} id={row.id} expiry={row.expiry} pair={c.pair} />}
            <Link href={`/customers/${row.customerId}/policy/${row.id}`} className="pw-soft-button">{t.open}</Link>
        </div>
    </details>
}
