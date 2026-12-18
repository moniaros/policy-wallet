import Link from "next/link"
import { db } from "@/lib/db"
import { athensDate } from "@/lib/wellness/nudges"
import { premiumHistory } from "@/lib/wallet/premium-history"
import { formatCurrency, formatDate } from "@/lib/i18n/format"
import { translator, type Key } from "@/lib/i18n/review"
import { confirmed, totals } from "@/lib/review/rules"
import { Form, Download } from "./Form"
import { Upgrade, Meta, Field, Notes, Remove, card, link, type Props } from "./UI"

export async function Value({ v, lang, period }: Props & { period?: string }) {
    const t = translator(lang)
    if (!v.permission.paid) return <Upgrade lang={lang} />
    const prefix =
        period === "last" ? String(Number(v.today.slice(0, 4)) - 1) : v.today.slice(0, period === "month" ? 7 : 4)
    const invoices = await db.invoice.findMany({
        where: {
            userId: v.userId,
            status: "paid",
            paidAt: { not: null },
            subscription: { userId: v.userId, plan: { planType: { not: "agent" } } },
        },
        select: { currency: true, totalAmount: true, paidAt: true },
    })
    const data = v.records.flatMap((r) => {
        const d = r.details
        if (!("date" in d) || !d.date.startsWith(prefix)) return []
        if (d.kind === "receipt") {
            const b = v.benefits.find((b) => b.item.id === d.item)
            if (
                (!b && v.active.some((p) => p.id === r.policyId)) ||
                (b &&
                    (b.item.period?.key ?? b.item.logPeriod?.key ?? v.today.slice(0, 4)) === d.period &&
                    (b.stale ||
                        b.status !== "used" ||
                        b.item.sourceVersion !== d.source ||
                        (b.usedOn && b.usedOn !== d.date)))
            )
                return []
        }
        return [d]
    })
    const line = (key: Key, values: { cents: number; currency: string }[]) =>
        t(key) +
        " · " +
        (totals(values)
            .map((r) => formatCurrency(r.cents / 100, lang, { currency: r.currency, decimals: 2 }))
            .join(" / ") || t("unknownValue"))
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
    const lines = [
        line(
            "paid",
            data.flatMap((d) => (d.kind === "paid" ? [d] : [])),
        ),
        line(
            "usedValue",
            data.flatMap((d) =>
                d.kind === "receipt" && d.cents != null ? [{ cents: d.cents, currency: d.currency }] : [],
            ),
        ),
        line(
            "confirmed",
            data.flatMap((d) =>
                d.kind === "renewal" && confirmed(d) != null
                    ? [{ cents: confirmed(d)!, currency: d.currency }]
                    : [],
            ),
        ),
        line(
            "reported",
            data.flatMap((d) =>
                d.kind === "renewal" && d.cents != null && !confirmed(d)
                    ? [{ cents: d.cents, currency: d.currency }]
                    : [],
            ),
        ),
        line(
            "subscription",
            invoices.flatMap((i) =>
                i.paidAt && athensDate(i.paidAt).startsWith(prefix)
                    ? [{ currency: i.currency.toUpperCase(), cents: Math.round(Number(i.totalAmount) * 100) }]
                    : [],
            ),
        ),
    ]
    const benefits = v.benefits.map((b) =>
        [
            b.policy.label,
            b.item.title[lang],
            t(b.status),
            b.deadline && formatDate(b.deadline, lang),
            ...b.item.terms.filter((a) => a.key === "cost" && b.item.state === "documented").map((a) => a.value),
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
                <nav aria-label={t("period")} className="flex flex-wrap gap-2">
                    {(["month", "year", "last"] as const).map((k) => (
                        <Link
                            className={(period ?? "year") === k ? "pw-primary-button" : "pw-soft-button"}
                            key={k}
                            href={"/review?view=value&period=" + k}
                        >
                            {t(k)}
                        </Link>
                    ))}
                </nav>
                <h3 className="font-semibold">
                    {t("period")} · {prefix}
                </h3>
                {lines.map((line) => (
                    <p key={line}>{line}</p>
                ))}
                <p className="text-muted-foreground">{t("summaryNote")}</p>
                <Download
                    name={prefix}
                    text={[
                        t("title"),
                        current,
                        possible,
                        t("periodNote"),
                        prefix,
                        ...lines,
                        t("summaryNote"),
                        t("benefitTerms"),
                        ...benefits,
                    ].join("\n")}
                />
                <Link href="/review?view=benefits" className={link}>
                    {t("benefits")}
                </Link>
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
