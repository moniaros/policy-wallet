import Link from "next/link"
import { db } from "@/lib/db"
import { athensDate } from "@/lib/wellness/nudges"
import { premiumHistory } from "@/lib/wallet/premium-history"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { translator, type Key } from "@/lib/i18n/review"
import { comparisonPeriods, periodLedger } from "@/lib/review/value"
import { totals } from "@/lib/review/rules"
import { Form, Download } from "./Form"
import { Upgrade, Meta, Field, Notes, Remove, card, link, type Props } from "./UI"

export async function Value({ v, lang, period }: Props & { period?: string }) {
    const t = translator(lang)
    if (!v.permission.paid) return <Upgrade message="previewValue" lang={lang} />
    const [prefix, previous] = comparisonPeriods(v.today, period)
    // The check-up tracker is keyed by policy and year, separate from ordinary period logs.
    // Avoid loading historical health data for owners without any such receipts.
    const checkupPolicies = v.records.flatMap(({ policyId, details: d }) =>
        policyId && d.kind === "receipt" && /^\d{4}$/.test(d.period) ? [policyId] : [],
    )
    const year = Number(v.today.slice(0, 4))
    const checkups = checkupPolicies.length
        ? await db.healthBenefitUsage.findMany({
              where: {
                  userId: v.userId,
                  policyKey: { in: [...new Set(checkupPolicies)] },
                  benefit: "annual_checkup",
                  status: "completed",
                  year: { gte: year - 2, lte: year },
              },
              select: { policyKey: true, year: true },
          })
        : []
    const invoices = await db.invoice.findMany({
        where: {
            userId: v.userId,
            status: "paid",
            paidAt: { not: null },
            subscription: { userId: v.userId, plan: { planType: { not: "agent" } } },
        },
        select: { currency: true, totalAmount: true, paidAt: true },
    })
    const amount = (values: { cents: number; currency: string }[]) =>
        totals(values)
            .map((r) => formatCurrency(r.cents / 100, lang, { currency: r.currency, decimals: 2 }))
            .join(" / ")
    const line = (key: Key, values: { cents: number; currency: string }[]) =>
        t(key) + " · " + (amount(values) || t("unknownValue"))
    const current = line(
        "policyTotal",
        v.active.flatMap((p) =>
            p.premium != null ? [{ cents: Math.round(p.premium * 100), currency: p.currency }] : [],
        ),
    )
    const possible = line(
        "potential",
        v.active.flatMap((p) => {
            const h = premiumHistory(p.documents, p.policyNumber)
            if (
                !h.change ||
                h.change.amount >= 0 ||
                !h.entries[0].notice ||
                v.records.some(
                    (r) =>
                        r.policyId === p.id &&
                        r.details.kind === "renewal" &&
                        r.details.end === p.end &&
                        r.details.outcome !== "considering",
                )
            )
                return []
            return [{ cents: Math.round(-h.change.amount * 100), currency: h.entries[0].currency! }]
        }),
    )
    const billed = invoices.flatMap((i) =>
        i.paidAt
            ? [
                  {
                      date: athensDate(i.paidAt),
                      currency: i.currency.toUpperCase(),
                      cents: Math.round(Number(i.totalAmount) * 100),
                  },
              ]
            : [],
    )
    const categories = ["paid", "usedValue", "confirmed", "reported", "subscription"] as const
    const selected = period === "month" || period === "last" ? period : "year"
    const statements = [prefix, previous].map((date) => {
        const ledger = periodLedger(v, billed, date, checkups)
        const label =
            date.length === 4
                ? date
                : new Intl.DateTimeFormat(lang === "el" ? "el-GR" : "en-GB", {
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                  }).format(new Date(date + "-01T00:00:00Z"))
        return { date, label, ledger, lines: categories.map((key) => line(key, ledger[key])) }
    })
    const hasMissing = statements.some(({ ledger }) => categories.some((key) => !ledger[key].length))
    const benefits = v.benefits
        .filter((b) => b.item.state === "documented" && !b.item.activationUnconfirmed)
        .map((b) =>
            [
                b.policy.label,
                b.item.title[lang],
                t(b.status),
                b.deadline && formatDate(b.deadline, lang),
                ...b.item.terms
                    .filter((a) => a.key === "cost" && b.item.state === "documented")
                    .map((a) => a.value),
            ]
                .filter(Boolean)
                .join(" · "),
        )
    return (
        <>
            <section className={card}>
                <h2 className="text-title font-semibold">{current}</h2>
                <p>{possible}</p>
                <p>{t("periodNote")}</p>
                <nav
                    aria-label={t("period")}
                    className="grid grid-cols-[auto_1fr_1fr] gap-1 rounded-xl bg-muted p-1 sm:grid-cols-3"
                >
                    {(["month", "year", "last"] as const).map((k) => (
                        <Link
                            aria-current={selected === k ? "page" : undefined}
                            className={`flex min-h-11 items-center justify-center rounded-lg px-1.5 text-center text-caption font-semibold sm:text-sm ${
                                selected === k ? "bg-primary text-primary-foreground" : "hover:underline"
                            }`}
                            key={k}
                            href={"/review?view=value&period=" + k}
                        >
                            {t(k)}
                        </Link>
                    ))}
                </nav>
                <div className="divide-y divide-border">
                    <div
                        className="grid grid-cols-2 gap-3 py-3 sm:grid-cols-[2fr_1fr_1fr]"
                        aria-hidden="true"
                    >
                        {statements.map(({ date, label }, index) => (
                            <div key={date} className={index ? "text-end" : "sm:col-start-2 sm:text-end"}>
                                <p className="text-caption text-muted-foreground">
                                    {t(index ? "previousPeriod" : "period")}
                                </p>
                                <strong>{label}</strong>
                            </div>
                        ))}
                    </div>
                    {categories.map((key) => (
                        <dl
                            key={key}
                            className="grid grid-cols-2 gap-x-3 gap-y-1 py-3 sm:grid-cols-[2fr_1fr_1fr]"
                        >
                            <dt className="col-span-2 text-sm sm:col-span-1">{t(key)}</dt>
                            {statements.map(({ date, label, ledger }, index) => {
                                const value = amount(ledger[key])
                                return (
                                    <dd
                                        key={date}
                                        className={
                                            index
                                                ? "text-end text-muted-foreground"
                                                : "font-semibold sm:text-end"
                                        }
                                    >
                                        <span className="sr-only">{label} </span>
                                        {value ? (
                                            <span className="tabular-nums">{value}</span>
                                        ) : (
                                            <>
                                                <span aria-hidden="true">—</span>
                                                <span className="sr-only">{t("unknownValue")}</span>
                                            </>
                                        )}
                                    </dd>
                                )
                            })}
                        </dl>
                    ))}
                </div>
                {hasMissing && <p className="text-caption text-muted-foreground">— {t("unknownValue")}</p>}
                <p className="text-muted-foreground">{t("summaryNote")}</p>
                {benefits.length > 0 && (
                    <details>
                        <summary className="cursor-pointer py-3 font-semibold">
                            {t("benefitTerms")} · {t("todayTerms")}
                        </summary>
                        <ul className="divide-y divide-border">
                            {benefits.map((label, i) => (
                                <li className="py-2" key={i}>
                                    {label}
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    <Download
                        name={prefix}
                        text={[
                            t("title"),
                            current,
                            possible,
                            t("periodNote"),
                            ...statements.flatMap((s) => [s.date, ...s.lines]),
                            t("summaryNote"),
                            t("benefitTerms") + " · " + t("todayTerms"),
                            ...benefits,
                        ].join("\n")}
                    />
                    <Link href="/review?view=benefits" className={link}>
                        {t("benefits")}
                    </Link>
                </div>
            </section>
            {v.active.map((p) => {
                if (!p.end) return null
                const row = v.records.find(
                    (r) => r.policyId === p.id && r.details.kind === "paid" && r.details.end === p.end,
                )
                const d = row?.details.kind === "paid" ? row.details : null
                return (
                    <details key={p.id} className={card}>
                        <summary className="cursor-pointer py-2 font-semibold">
                            {t("paid")} · {p.label}
                        </summary>
                        <p>{t("paidNote")}</p>
                        <Form>
                            <Meta row={row} policyId={p.id} kind="paid" />
                            <input type="hidden" name="end" value={p.end} />
                            <input type="hidden" name="currency" value={p.currency} />
                            <Field
                                name="date"
                                type="date"
                                value={d?.date ?? v.today}
                                max={v.today}
                                label={t("date")}
                                required
                            />
                            <Field
                                name="cents"
                                label={t("amountPaid") + " · " + p.currency}
                                value={d ? d.cents / 100 : ""}
                                required
                            />
                            <Notes lang={lang} notes={false} />
                        </Form>
                        {row && <Remove row={row} lang={lang} />}
                    </details>
                )
            })}
        </>
    )
}
