import { agenda } from "@/lib/review/agenda"
import Link from "next/link"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { additionalVisit, receiptIdentity, receiptsFor } from "@/lib/review/receipts"
import { allowance } from "@/lib/review/service"
import { card, link, Field, Check, Meta, Notes, Remove, Upgrade, type Props } from "./UI"
import { Form, Attachment } from "./Form"

export function Benefits({ v, lang }: Props) {
    const t = translator(lang)
    const listed = v.benefits.filter(
        (b) => b.item.state === "documented" && !b.item.activationUnconfirmed && !b.stale,
    )
    return (
        <>
            {listed.length > 0 && (
                <p className="font-semibold">
                    {t("documentedCount")} · {listed.length}
                </p>
            )}
            {!v.benefits.length && <p>{t("empty")}</p>}
            {v.benefits.map((b) => {
                const visits = receiptsFor(v, b)
                const left = allowance(
                    b,
                    visits.reduce((n, r) => n + (r.current ? r.details.units : 0), 0),
                )
                return (
                    <article key={b.item.id} id={"use-" + b.item.id} className={card}>
                        <p className="text-caption text-muted-foreground">
                            {b.policy.label} · {t(b.status)}
                        </p>
                        <h3 className="text-title font-semibold">{b.item.title[lang]}</h3>
                        {(b.changed || b.stale) && <p>{t("sourceChanged")}</p>}
                        {left !== null && (
                            <p>
                                <strong>{left}</strong> · {t("allowance")}
                            </p>
                        )}
                        <Link className={link} href={"/wellness#" + b.item.id}>
                            {t(b.status === "used" ? "all" : "record")}
                        </Link>
                        {v.permission.paid && b.status === "used" && !b.stale && (
                            <>
                                {visits.map((visit) => (
                                    <Receipt key={visit.row.id} v={v} lang={lang} benefit={b} visit={visit} />
                                ))}
                                <Receipt
                                    key={"new-" + visits.length}
                                    v={v}
                                    lang={lang}
                                    benefit={b}
                                    extra={visits.length > 0}
                                />
                            </>
                        )}
                    </article>
                )
            })}
            {!v.permission.paid && <Upgrade message="previewBenefits" lang={lang} />}
        </>
    )
}

function Receipt({
    v,
    lang,
    benefit: b,
    visit,
    extra = false,
}: Props & {
    benefit: Props["v"]["benefits"][number]
    visit?: ReturnType<typeof receiptsFor>[number]
    extra?: boolean
}) {
    const t = translator(lang)
    const d = visit?.details
    const row = visit?.row
    const identity = receiptIdentity(b, v.today)
    const period = b.item.period ?? b.item.logPeriod
    const fixed = !extra && !(row && additionalVisit(row, identity)) ? b.usedOn : null
    const last =
        period && period.end <= v.today
            ? new Date(Date.parse(period.end) - 86400000).toISOString().slice(0, 10)
            : v.today
    const currency = d?.currency ?? v.active.find((p) => p.id === b.item.policyId)?.currency ?? "EUR"
    return (
        <div className="border-t border-border pt-3">
            {d && (
                <p className="font-semibold">
                    {[
                        formatDate(d.date, lang),
                        d.provider,
                        d.member,
                        d.cents != null && formatCurrency(d.cents / 100, lang, { currency, decimals: 2 }),
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </p>
            )}
            {visit && !visit.current && <p>{t("reviewDate")}</p>}
            {row?.hasFile && <Attachment id={row.id} />}
            <details>
                <summary className="cursor-pointer py-3 font-semibold">
                    {t(d ? "editVisit" : extra ? "anotherVisit" : "receipt")}
                </summary>
                <p>{t("benefitHint")}</p>
                <Form>
                    <Meta row={row} policyId={b.policy.id} kind="receipt" />
                    <input type="hidden" name="item" value={identity.item} />
                    <input type="hidden" name="source" value={identity.source} />
                    <input type="hidden" name="period" value={identity.period} />
                    <Field
                        name="date"
                        label={t("date")}
                        type="date"
                        value={fixed ?? d?.date ?? last}
                        max={fixed ?? last}
                        min={fixed ?? period?.start ?? v.today.slice(0, 4) + "-01-01"}
                        required
                    />
                    <Field
                        name="units"
                        label={t("units")}
                        type="number"
                        value={d?.units ?? 1}
                        min="1"
                        max="999"
                        required
                    />
                    <Field name="cents" label={t("amount")} value={d?.cents != null ? d.cents / 100 : ""} />
                    <Field name="currency" label={t("currency")} value={currency} required />
                    <Field name="provider" label={t("provider")} value={d?.provider} />
                    {v.permission.family ? (
                        <Field name="member" label={t("member")} value={d?.member} />
                    ) : (
                        <input type="hidden" name="member" value="" />
                    )}
                    {extra && (
                        <>
                            <input type="hidden" name="additionalVisit" value="yes" />
                            <Check name="separate" text={t("separateUse")} required />
                        </>
                    )}
                    <Notes lang={lang} value={d?.note} attachment />
                </Form>
            </details>
            {row && <Remove row={row} lang={lang} />}
        </div>
    )
}

export function Agenda({ v, lang }: Props) {
    const t = translator(lang)
    const { tasks, next, describe } = agenda(v, lang)
    const remaining = tasks.filter((task) => task !== next)
    return (
        <>
            {next && (
                <section className="rounded-2xl bg-primary p-5 text-primary-foreground [overflow-wrap:anywhere]">
                    <h2 className="text-sm">{t("next")}</h2>
                    <Link
                        href={next.href}
                        className="block py-2 text-title font-semibold underline underline-offset-4"
                    >
                        {next.title}
                    </Link>
                    <p>{describe(next)}</p>
                </section>
            )}
            {remaining.length > 0 || !next ? (
                <section className={card}>
                    <h2 className="text-title font-semibold">{t("agenda")}</h2>
                    {!tasks.length && <p>{t("empty")}</p>}
                    <ul className="divide-y divide-border">
                        {remaining.map((task) => (
                            <li key={task.id}>
                                <Link className="block py-3 [overflow-wrap:anywhere]" href={task.href}>
                                    <span className={link}>{task.title}</span>
                                    <span className="block text-sm text-muted-foreground">
                                        {describe(task)}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    <Link className="pw-soft-button" href="/wellness">
                        {t("all")}
                    </Link>
                </section>
            ) : (
                !next.href.startsWith("/wellness") && (
                    <Link className="pw-soft-button" href="/wellness">
                        {t("all")}
                    </Link>
                )
            )}
        </>
    )
}
