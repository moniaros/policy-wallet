import { formatDate, formatCurrency } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { Revoke } from "./Family"
import { Attachment } from "./Form"
import { card, type Props } from "./UI"

// Access to one's own retained records, exports, deletion and revocation survives a downgrade.
export function Records({ v, lang }: Props) {
    const t = translator(lang)
    if (!v.records.length) return null
    return (
        <details className={card}>
            <summary className="cursor-pointer py-3 font-semibold">
                {t("savedRecords")} · {v.records.length}
            </summary>
            <p>{t("accessNote")}</p>
            {v.records.map((row) => {
                const d = row.details
                const label = v.active.find((p) => p.id === row.policyId)?.label
                const date = "date" in d ? d.date : row.updatedAt
                return (
                    <details key={row.id} className="border-t border-border">
                        <summary className="cursor-pointer py-3">
                            {[t(d.kind), label, formatDate(date, lang)].filter(Boolean).join(" · ")}
                        </summary>
                        {d.kind === "member" && <p>{d.name}</p>}
                        {(d.kind === "calendar" || d.kind === "claimFile") && <p>{d.title}</p>}
                        {d.kind === "claim" && (
                            <>
                                <p>
                                    {t(d.stage)} · {d.location}
                                </p>
                                {d.contacts?.map((c, i) => (
                                    <p key={i}>
                                        {formatDate(c.date, lang)} · {t(c.channel)} · {c.summary}
                                    </p>
                                ))}
                            </>
                        )}
                        {d.kind === "packet" && d.reply && (
                            <p>
                                {t("reply")} · {d.reply}
                            </p>
                        )}
                        {d.kind === "settings" && <p>{t(d.cadence)}</p>}
                        {d.kind === "renewal" && <p>{t(d.outcome)}</p>}
                        {d.kind === "receipt" && (
                            <p>
                                {d.provider} · {d.member}
                            </p>
                        )}
                        {"cents" in d && d.cents != null && (
                            <p>{formatCurrency(d.cents / 100, lang, { currency: d.currency, decimals: 2 })}</p>
                        )}
                        {"note" in d && <p>{d.note}</p>}
                        {row.hasFile && <Attachment id={row.id} />}
                        <Revoke row={row} lang={lang} />
                    </details>
                )
            })}
        </details>
    )
}
