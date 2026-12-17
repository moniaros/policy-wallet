"use client"

import { FileText } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format"
import type { compareTerms } from "@/lib/agent/renewal-review"

export function Comparison({ comparison: c, policyId }: { comparison: ReturnType<typeof compareTerms>; policyId?: string }) {
    const { language } = useLanguage()
    const t = reviewCopy[language]
    const sources = [c.before, c.after]
    const amount = (n: number | null, currency?: string | null) => currency
        ? formatCurrency(n, language, { currency, decimals: 2 })
        : formatNumber(n, language, { maximumFractionDigits: 2 })
    const reason = c.mismatch ? t.mismatch : c.ambiguous ? t.ambiguous : !c.pair ? t.needPair : c.delta === null ? t.basis : null
    return <div className="@container space-y-3">
            {reason && <p>{reason}</p>}
            {c.pair && !c.fields.length && <p>{t.noTerms}</p>}
            {policyId && c.hasChanges && <p>{t.check}</p>}
            {c.pair && c.partial && <p>{t.partial}</p>}
            {c.after && <table role="table" className="@max-sm:block w-full table-fixed text-left text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">
                <thead role="rowgroup" className="@max-sm:block"><tr role="row" className="@max-sm:grid @max-sm:grid-cols-2"><th role="columnheader" scope="col" className="@max-sm:sr-only p-2">{t.field}</th>
                    {sources.map((s, i) => <th role="columnheader" scope="col" key={i} className="p-2 align-top">
                        {i ? t.after : t.before}
                        {s && !policyId && <span className="block font-normal">{formatDate(s.date, language)}{s.notice && <span className="block">{t.notice}</span>}</span>}
                        {s && policyId && <a className="mt-1 block min-h-11 font-normal underline underline-offset-2" target="_blank" rel="noopener noreferrer"
                            href={`/api/v1/policies/${policyId}/documents/${s.id}`}>
                            <FileText size={14} aria-hidden="true" className="mr-1 inline @max-sm:block" />{s.date ? formatDate(s.date, language) : t.source}
                            {s.notice && <span className="block">{t.notice}</span>}
                        </a>}
                    </th>)}
                </tr></thead>
                <tbody role="rowgroup" className="@max-sm:block">
                    {(["premium", "currency", "frequency", ...c.fields] as const).map(key => {
                        const changed = key === "premium" ? !!c.delta :
                            key === "frequency" || key === "currency" ? c.basisChanges.includes(key) : c.changed.includes(key)
                        return <tr role="row" key={key} className={`border-t @max-sm:grid @max-sm:grid-cols-2 ${changed ? "bg-muted font-semibold" : ""}`}>
                            <th role="rowheader" className="p-2 font-medium @max-sm:col-span-2 @max-sm:pb-0" scope="row">{t[key]}</th>
                            {sources.map((s,i) => {
                                const value = !s ? null : key === "premium" ? amount(s.premium, s.currency)
                                    : key === "frequency" ? s.frequency && t[s.frequency]
                                    : key === "currency" ? s.currency : s.values[key]
                                return <td role="cell" key={i} className="p-2 @max-sm:pt-1">{typeof value === "boolean" ? value ? t.yes : t.no
                                    : typeof value === "number" ? amount(value) : value ?? "—"}</td>
                            })}
                        </tr>
                    })}
                </tbody>
            </table>}
            <p className="text-xs text-muted-foreground">{t.scope}</p>
    </div>
}
