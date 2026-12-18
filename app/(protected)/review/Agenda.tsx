import { followUps } from "@/lib/review/signals"
import Link from "next/link"
import { formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { allowance } from "@/lib/review/service"
import { card, link, Field, Meta, Notes, Remove, Upgrade, type Props } from "./UI"
import { Form, Attachment } from "./Form"

export function Benefits({ v, lang }: Props) {
    const t = translator(lang)
    return (
        <>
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
                    <article key={b.item.id} className={card}>
                        <p className="text-caption text-muted-foreground">
                            {b.policy.label} · {t(b.status)}
                        </p>
                        <h3 className="text-title font-semibold">{b.item.title[lang]}</h3>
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
                                        value={d?.currency ?? "EUR"}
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
            {!v.permission.paid && <Upgrade lang={lang} />}
        </>
    )
}
export function Agenda({ v, lang }: Props) {
    const t = translator(lang)
    const dates = v.active.filter((p) => p.days != null && p.days >= 0 && p.days <= 90)
    const first = v.plan[0]
    const followups = followUps(v).map(({ date, view, id, details }) => ({
        date,
        view,
        id,
        title: details.kind === "calendar" ? details.title : t(details.kind),
    }))
    const imminent = followups[0] && followups[0].date <= v.today ? followups[0] : null
    return (
        <>
            <section className="rounded-2xl bg-primary p-5 text-primary-foreground">
                <h2 className="text-sm">{t("next")}</h2>
                <Link
                    href={
                        imminent
                            ? "/review?view=" + imminent.view
                            : first
                              ? "/wellness#" + first.item.id
                              : dates.length
                                ? "/review?view=cost"
                                : "/wallet"
                    }
                    className="block py-2 text-title font-semibold underline underline-offset-4"
                >
                    {imminent?.title ?? first?.item.title[lang] ?? t(dates.length ? "cost" : "wallet")}
                </Link>
                {!imminent && first && (
                    <p>
                        {first.policy.label} ·{" "}
                        {first.date
                            ? t(first.date <= v.today ? "urgent" : "planned") + " · " + formatDate(first.date, lang)
                            : t(first.status === "unused" ? "unused" : "suggested")}
                    </p>
                )}
            </section>
            <section className={card}>
                <h2 className="text-title font-semibold">{t("agenda")}</h2>
                {followups.map((f) => (
                    <div key={f.id}>
                        <Link className={link} href={"/review?view=" + f.view}>
                            {formatDate(f.date, lang)} · {f.title}
                        </Link>
                    </div>
                ))}
                {!followups.length &&
                    !dates.length &&
                    !v.plan.some((b) => b.date && Date.parse(b.date) - Date.parse(v.today) <= 90 * 86400000) &&
                    !v.active.some((p) => p.duties.length) && <p>{t("empty")}</p>}
                {dates.map((p) => (
                    <div key={p.id}>
                        <Link className={link} href={"/wallet/" + p.id + "?section=dates#dates"}>
                            {formatDate(p.end, lang)} · {p.label} · {t("expires")}
                        </Link>
                    </div>
                ))}
                {v.plan
                    .filter((b) => b.date && Date.parse(b.date) - Date.parse(v.today) <= 90 * 86400000)
                    .map((b) => (
                        <div key={b.item.id}>
                            <Link className={link} href={"/wellness#" + b.item.id}>
                                {formatDate(b.date, lang)} · {b.item.title[lang]} · {b.policy.label}
                            </Link>
                        </div>
                    ))}
                {v.active.flatMap((p) =>
                    p.duties.map((d) => (
                        <div key={p.id + d.id}>
                            <Link href={"/wallet/" + p.id} className={link}>
                                {p.label} · {t("duty")}
                            </Link>
                            <p>
                                {d.dueBy && formatDate(d.dueBy, lang)} {d.summary?.[lang] || d.text}
                            </p>
                        </div>
                    )),
                )}
                <Link className="pw-soft-button" href="/wellness">
                    {t("all")}
                </Link>
            </section>
        </>
    )
}
