"use client"

import { useState } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { workflowCopy } from "@/lib/i18n/review-workflow"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import type { compareTerms } from "@/lib/agent/renewal-review"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { Comparison } from "@/components/wallet/policy-detail/RenewalComparison"

type Props = {
    brand: { agency: string; contact: string; color: string; logo: string | null }
    comparison: ReturnType<typeof compareTerms>
    prepared: string
    expiry: string | null
    branch: string
    number: string | null
    insurer: string
}

export function RenewalReport({ brand, comparison: c, prepared, expiry, branch, number, insurer }: Props) {
    const { language } = useLanguage()
    const w = workflowCopy[language]
    const t = reviewCopy[language]
    const [confirmed, setConfirmed] = useState(false)
    return <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <style>{`@media print {
            body:has(#renewal-sheet) *:not(:has(#renewal-sheet)):not(#renewal-sheet):not(#renewal-sheet *) { display:none!important }
            body:has(#renewal-sheet), body *:has(#renewal-sheet) { display:block!important; height:auto!important; min-height:0!important; overflow:visible!important; padding:0!important; margin:0!important; transform:none!important }
            #renewal-sheet { box-shadow:none; padding:0; print-color-adjust:exact }
            #renewal-sheet tr { break-inside:avoid }
        }`}</style>
        <div className="pw-card pw-pad flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{w.confirm}
            </label>
            <button type="button" className="pw-primary-button" disabled={!confirmed} onClick={() => window.print()}>{w.print}</button>
        </div>
        <article id="renewal-sheet" className="space-y-4 rounded-xl border-t-8 bg-white p-5 text-sm text-slate-900 shadow-sm [overflow-wrap:anywhere] sm:p-8"
            style={{ borderTopColor: brand.color }} lang={language}>
            <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                <div>
                    <p className="text-lg font-semibold">{brand.agency}</p>
                    {brand.contact && <p>{brand.contact}</p>}
                </div>
                {brand.logo && <img alt="" referrerPolicy="no-referrer" className="max-h-16 max-w-40 object-contain" src={brand.logo} />}
            </header>
            {!confirmed && <strong className="block">{w.draft}</strong>}
            <h1 className="text-h3 font-semibold">{w.report}</h1>
            <p>{[insurer, normalizeBranch(branch).label[language], number].filter(Boolean).join(" · ")}</p>
            <p>{w.date} · {formatDate(prepared, language)} · {t.expiry} · {formatDate(expiry, language)}</p>
            {c.delta !== null && c.after?.currency && <p className="text-lg font-semibold">
                {t.delta} {c.delta > 0 && "+"}{formatCurrency(c.delta, language, { currency: c.after.currency, decimals: 2 })}
                {c.percent !== null && " (" + formatNumber(c.percent, language, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }) + ")"}
            </p>}
            <h2 className="font-semibold">{w.sources}</h2>
            <Comparison comparison={c} />
            <footer className="border-t pt-3 text-xs">{w.disclaimer}</footer>
        </article>
    </div>
}
