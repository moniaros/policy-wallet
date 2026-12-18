import Link from "next/link"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { renewalReview } from "@/lib/review/renewal"
import { outcomes } from "@/lib/review/rules"
import { card, link, Field, Meta, Notes, Select, Remove, Upgrade, type Props } from "./UI"
import { Form, Download, Visit } from "./Form"

export function Renewals({ v, lang }: Props) {
    const t = translator(lang)
    if (!v.permission.paid)
        return (
            <>
                <Link className={link} href="/wallet#monthly-review">
                    {t("history")}
                </Link>
                <Upgrade message="previewCost" lang={lang} />
            </>
        )
    const reviews = v.active.map((p) => ({ p, report: renewalReview(p.documents, p.policyNumber, lang) }))
    return (
        <>
            <Link className={link} href="/wallet#monthly-review">
                {t("overlap")}
            </Link>
            {reviews.some(({ report }) => report.h.change) && <Visit kind="comparison" />}
            {reviews.map(({ p, report: { h, summary, trend, changes, questions } }) => {
                const record = v.records.find(
                    (r) => r.policyId === p.id && r.details.kind === "renewal" && r.details.end === p.end,
                )
                const d = record?.details.kind === "renewal" ? record.details : null
                const reading = h.entries
                    .slice(0, 2)
                    .map((e) => e.id)
                    .join("|")
                const prices = h.entries.map(
                    (e) =>
                        formatDate(e.date, lang) +
                        " – " +
                        formatDate(e.end, lang) +
                        " · " +
                        formatCurrency(e.amount, lang, { currency: e.currency!, decimals: 2 }),
                )
                const lines = [p.label, ...prices, summary, ...changes, t("basis"), t("negotiation"), ...questions]
                return (
                    <article className={card} key={p.id} id={"policy-" + p.id}>
                        <h2 className="text-title font-semibold">{p.label}</h2>
                        <p className="rounded-xl bg-primary-soft p-3 font-semibold dark:bg-primary/10">{summary}</p>
                        {trend && (
                            <p>
                                {t("totalChange")} · {trend}
                            </p>
                        )}
                        {h.entries.map((e, i) => (
                            <div key={e.id}>
                                <a className={link} href={"/api/v1/policies/" + p.id + "/documents/" + e.id}>
                                    {prices[i]}
                                </a>
                            </div>
                        ))}
                        {changes.length ? (
                            <ul className="list-disc space-y-1 ps-4">
                                {changes.map((s, i) => (
                                    <li key={i}>{s}</li>
                                ))}
                            </ul>
                        ) : (
                            <p>{t("noChanges")}</p>
                        )}
                        <p className="text-muted-foreground">{t("basis")}</p>
                        <details>
                            <summary className="cursor-pointer py-3 font-semibold">{t("negotiation")}</summary>
                            <ul className="list-disc space-y-2 ps-4">
                                {questions.map((q) => (
                                    <li key={q}>{q}</li>
                                ))}
                            </ul>
                            <Download text={lines.join("\n")} name="renewal" />
                        </details>
                        <Link className={link} href={"/wallet/" + p.id + "?section=documents#documents"}>
                            {t("upload")}
                        </Link>
                        {p.end && (
                            <details>
                                <summary className="cursor-pointer py-3 font-semibold">
                                    {t("renewal")}
                                    {d ? " · " + t(d.outcome) : ""}
                                </summary>
                                <p>{t("decisionNote")}</p>
                                <Form>
                                    <Meta row={record} policyId={p.id} kind="renewal" />
                                    <input type="hidden" name="end" value={p.end} />
                                    <input type="hidden" name="currency" value={p.currency} />
                                    <input type="hidden" name="reading" value={reading} />
                                    <fieldset key={reading}>
                                        <legend className="font-semibold">{t("preparation")}</legend>
                                        {(["price", "terms", "extras"] as const).map((value, i) => (
                                            <label key={value} className="flex items-start gap-2 py-3">
                                                <input
                                                    type="checkbox"
                                                    className="mt-1 size-4 shrink-0"
                                                    name="prepared"
                                                    value={value}
                                                    defaultChecked={
                                                        d?.reading === reading && d.prepared?.includes(value)
                                                    }
                                                />
                                                {questions[i]}
                                            </label>
                                        ))}
                                    </fieldset>
                                    <Select
                                        name="outcome"
                                        label="renewal"
                                        options={outcomes}
                                        lang={lang}
                                        value={d?.outcome}
                                    />
                                    <Field
                                        name="date"
                                        type="date"
                                        value={d?.date ?? v.today}
                                        max={v.today}
                                        label={t("date")}
                                        required
                                    />
                                    <Field
                                        name="due"
                                        type="date"
                                        value={d?.due && d.due >= v.today ? d.due : ""}
                                        min={v.today}
                                        label={t("due")}
                                    />
                                    <Field
                                        name="offer"
                                        label={t("offer") + " · " + p.currency}
                                        value={d?.offer ? d.offer / 100 : ""}
                                    />
                                    <Field
                                        name="accepted"
                                        label={t("accepted") + " · " + p.currency}
                                        value={d?.accepted ? d.accepted / 100 : ""}
                                    />
                                    <Field
                                        name="cents"
                                        label={t("reported") + " · " + p.currency}
                                        value={d?.cents ? d.cents / 100 : ""}
                                    />
                                    <Notes lang={lang} value={d?.note} />
                                </Form>
                            </details>
                        )}
                        {record && <Remove row={record} lang={lang} />}
                    </article>
                )
            })}
        </>
    )
}
