import { groupNotificationEventRows } from "@/lib/notifications/event-grouping"
import { presentStoredNotification } from "@/lib/notifications/stored-content"
import Link from "next/link"
import { db } from "@/lib/db"
import { formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { alertSignals, preference, signals } from "@/lib/review/signals"
import { periods } from "@/lib/review/rules"
import { Form } from "./Form"
import { Upgrade, Meta, Select, Check, card, link, input, type Props } from "./UI"

/** Someone who already pays is never sold the plan again because the feature is switched off. */
function NoMonitor({ paid, lang }: { paid: boolean; lang: Props["lang"] }) {
    if (paid) return <p className="text-sm text-muted-foreground">{translator(lang)("monitorUnavailable")}</p>
    return <Upgrade message="previewAlerts" lang={lang} />
}

export function Digest({ v, lang, fromAlert }: Props & { fromAlert?: boolean }) {
    const t = translator(lang)
    if (!v.permission.monitor) return <NoMonitor paid={v.permission.paid} lang={lang} />
    const settings = fromAlert ? preference(v) : null
    const focused = settings && settings.cadence !== "off"
    const rows = focused ? alertSignals(v, settings) : signals(v)
    return (
        <section className={card}>
            <h2 className="text-title font-semibold">
                {t(focused && settings.cadence !== "monthly" ? "alertReview" : "digest")}
            </h2>
            {!rows.length && <p>{t("empty")}</p>}
            <ul className="divide-y divide-border">
                {rows.map((row) => (
                    <li key={row.id}>
                        <Link className={link} href={row.href}>
                            {[t(row.key), row.label, row.date && formatDate(row.date, lang)]
                                .filter(Boolean)
                                .join(" · ")}
                        </Link>
                    </li>
                ))}
            </ul>
            <Link className="pw-soft-button" href="/review?view=settings">
                {t("settings")}
            </Link>
        </section>
    )
}
export async function Monitor({ v, lang }: Props) {
    const t = translator(lang)
    const s = preference(v)
    const row = v.records.find((r) => r.kind === "settings")
    if (!v.permission.monitor) return <NoMonitor paid={v.permission.paid} lang={lang} />
    const history = await db.notificationEvent.findMany({
        where: { userId: v.userId, eventType: "review_ready" },
        select: {
            id: true,
            readAt: true,
            dedupeKey: true,
            title: true,
            eventType: true,
            message: true,
            status: true,
            createdAt: true,
            channel: true,
        },
        orderBy: { createdAt: "desc" },
        take: 12,
    })
    return (
        <section className={card}>
            <h2 className="text-title font-semibold">{t("monitor")}</h2>
            <p>{t("hint")}</p>
            <Form>
                <Meta row={row} kind="settings" />
                <Select name="cadence" label="cadence" options={periods} lang={lang} value={s?.cadence ?? "off"} />
                <label className="block">
                    {t("leadDays")}
                    <select key={s?.lead} name="lead" className={input} defaultValue={s?.lead ?? 30}>
                        {[7, 30, 60, 90].map((day) => (
                            <option key={day}>{day}</option>
                        ))}
                    </select>
                </label>
                <Check name="email" text={t("email")} on={s?.email} />
            </Form>
            {s && s.cadence !== "off" && (
                <Form key={row?.updatedAt.toISOString()} actionLabel="checkNow">
                    <input type="hidden" name="action" value="checkNow" />
                    <p className="text-muted-foreground">{t("checkHint")}</p>
                </Form>
            )}
            <h3 className="font-semibold">{t("delivery")}</h3>
            {!history.length && <p>{t("empty")}</p>}
            {groupNotificationEventRows(history).map(({ representative: r, rows }) => (
                <div key={r.id}>
                    <strong>
                        {formatDate(r.createdAt, lang)} ·{" "}
                        {presentStoredNotification(r.eventType, r.title, r.message).title[lang]}
                    </strong>
                    {rows.map((h) => (
                        <p key={h.id}>
                            {t(h.channel === "email" ? "emailChannel" : "in_app")} ·{" "}
                            {t(
                                (["sent", "skipped", "expired", "queued"] as const).find((k) => k === h.status) ??
                                    "failedDelivery",
                            )}
                        </p>
                    ))}
                </div>
            ))}
        </section>
    )
}
