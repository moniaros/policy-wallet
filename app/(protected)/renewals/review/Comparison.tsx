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
    return <>
            {reason && <p>{reason}</p>}
            {c.pair && !c.fields.length && <p>{t.noTerms}</p>}
            {policyId && c.hasChanges && <p>{t.check}</p>}
            {c.pair && c.partial && <p>{t.partial}</p>}
            {c.after && <table className="w-full table-fixed text-left text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">
                <thead><tr><th scope="col" className="p-2">{t.field}</th>
                    {sources.map((s, i) => <th scope="col" key={i} className="p-2 align-top">
                        {i ? t.after : t.before}
                        {s && !policyId && <span className="block font-normal">{formatDate(s.date, language)}{s.notice && <span className="block">{t.notice}</span>}</span>}
                        {s && policyId && <a className="mt-1 block font-normal underline" target="_blank" rel="noopener noreferrer"
                            href={`/api/v1/policies/${policyId}/documents/${s.id}`}>
                            <FileText size={14} className="mr-1 inline" />{s.date ? formatDate(s.date, language) : t.source}
                            {s.notice && <span className="block">{t.notice}</span>}
                        </a>}
                    </th>)}
                </tr></thead>
                <tbody>
                    {(["premium", "currency", "frequency", ...c.fields] as const).map(key => {
                        const changed = key === "premium" ? !!c.delta :
                            key === "frequency" || key === "currency" ? c.basisChanges.includes(key) : c.changed.includes(key)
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
    </>
}
