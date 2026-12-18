import { agenda } from "@/lib/review/agenda"
import Link from "next/link"
import { formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { allowance } from "@/lib/review/service"
import { card, link, Field, Meta, Notes, Remove, Upgrade, type Props } from "./UI"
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
                const period = b.item.period?.key ?? b.item.logPeriod?.key ?? v.today.slice(0, 4)
                const record = v.records.find(
                    (r) =>
                        r.details.kind === "receipt" &&
                        r.details.item === b.item.id &&
                        r.details.period === period &&
                        r.details.source === b.item.sourceVersion,
                )
                const d = record?.details.kind === "receipt" ? record.details : null
                const left = allowance(b, d?.units ?? 0)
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
                            <details>
                                <summary className="cursor-pointer py-3 font-semibold">
                                    {t("receipt")}
                                    {d ? " · " + formatDate(d.date, lang) : ""}
                                </summary>
                                <p>{t("benefitHint")}</p>
                                <Form>
                                    <Meta row={record} policyId={b.policy.id} kind="receipt" />
                                    <input type="hidden" name="item" value={b.item.id} />
                                    <input type="hidden" name="source" value={b.item.sourceVersion} />
                                    <input type="hidden" name="period" value={period} />
                                    <Field
                                        name="date"
                                        label={t("date")}
                                        type="date"
                                        value={b.usedOn ?? d?.date ?? v.today}
                                        max={b.usedOn ?? v.today}
                                        min={b.usedOn ?? b.item.period?.start ?? b.item.logPeriod?.start}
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
                                    <Field
                                        name="cents"
                                        label={t("amount")}
                                        value={d?.cents != null ? d.cents / 100 : ""}
                                    />
                                    <Field
                                        name="currency"
                                        label={t("currency")}
                                        value={
                                            d?.currency ??
                                            v.active.find((p) => p.id === b.item.policyId)?.currency ??
                                            "EUR"
                                        }
                                        required
                                    />
                                    <Field name="provider" label={t("provider")} value={d?.provider} />
                                    {v.permission.family ? (
                                        <Field name="member" label={t("member")} value={d?.member} />
                                    ) : (
                                        <input type="hidden" name="member" value="" />
                                    )}
                                    <Notes lang={lang} value={d?.note} attachment />
                                </Form>
                            </details>
                        )}
                        {record?.hasFile && <Attachment id={record.id} />}
                        {record && <Remove row={record} lang={lang} />}
                    </article>
                )
            })}
            {!v.permission.paid && <Upgrade message="previewBenefits" lang={lang} />}
        </>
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
                                    <span className="block text-sm text-muted-foreground">{describe(task)}</span>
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
