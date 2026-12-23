import { agenda } from "@/lib/review/agenda"
import Link from "next/link"
import { ArrowRight, CalendarClock } from "lucide-react"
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

/**
 * The next step only. The full list lives in «Ενέργειες», built from this same agenda
 * (lib/todo/build.ts); printing it here again gave one renewal two pages to be settled on.
 */
export function Agenda({ v, lang }: Props) {
    const t = translator(lang)
    const { tasks, next, describe } = agenda(v, lang)
    // With nothing to review, the next step is a policy, not the prevention plan.
    const idle = v.active.length
        ? { text: t("empty"), href: "/wellness", label: t("all") }
        : { text: t("noPolicy"), href: "/wallet", label: t("wallet") }
    return (
        <section
            className="pw-card pw-pad !border-transparent !bg-primary-soft [overflow-wrap:anywhere] dark:!bg-primary/15"
            aria-labelledby="review-next"
        >
            <div className="flex items-start gap-3">
                <span className="pw-card-chip !bg-background/80 dark:!bg-white/10" aria-hidden>
                    <CalendarClock className="size-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 id="review-next" className="text-body-lg font-semibold leading-snug tracking-tight">
                        {next ? next.title : t("next")}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-foreground/80">{next ? describe(next) : idle.text}</p>
                </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href={next?.href ?? idle.href} className="pw-primary-button inline-flex min-h-11 items-center gap-2">
                    {next ? t("next") : idle.label}
                    <ArrowRight className="size-4" aria-hidden />
                </Link>
                {tasks.length > 1 && (
                    <Link href="/recommendations" className="inline-flex min-h-11 items-center text-sm font-medium text-foreground/70 hover:underline">
                        {t("allActions").replace("{count}", String(tasks.length))}
                    </Link>
                )}
            </div>
        </section>
    )
}
