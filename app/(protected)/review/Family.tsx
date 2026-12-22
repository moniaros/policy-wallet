import Link from "next/link"
import { CalendarAccess } from "./CalendarAccess"
import { db } from "@/lib/db"
import { getCachedProtectionScore } from "@/lib/services/gap-engine"
import { translator } from "@/lib/i18n/review"
import { formatDate, formatCurrency } from "@/lib/i18n/format"
import { received, calendarRecipients } from "@/lib/review/permissions"
import { familyWalletsOf, familySharedPolicyWhere } from "@/lib/wallet/family-visibility"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { policyTitleLines } from "@/lib/wallet/policy-title"
import { termPremium } from "@/lib/wallet/policy-facts"
import { premiumCurrencyOf, selectPremiumBearingPolicies } from "@/lib/wallet/premium-footprint"
import { totals } from "@/lib/review/rules"
import {
    link,
    card,
    input,
    Notes,
    Field,
    Meta,
    Upgrade,
    Remove,
    Check,
    type Props,
    type Entry,
    type Lang,
} from "./UI"
import { Form } from "./Form"

export async function Protection({ v, lang }: Props) {
    const t = translator(lang)
    const [score, history] = await Promise.all([
        getCachedProtectionScore(v.userId),
        db.riskProfileVersion.findMany({
            where: { userId: v.userId },
            orderBy: { version: "desc" },
            take: 2,
            select: {
                version: true,
                trigger: true,
                computedAt: true,
                assessmentCoverage: true,
                indeterminate: true,
                overallScore: true,
                openFindingCount: true,
            },
        }),
    ])
    return (
        <details className={card}>
            <summary className="cursor-pointer py-3 font-semibold">{t("attention")}</summary>
            <p>{t("scoreHint")}</p>
            <p>{t("scoreBasis")}</p>
            {!score || score.indeterminate || score.assessmentCoverage == null ? (
                <p>{t("scoreUnknown")}</p>
            ) : (
                <>
                    <p>
                        {t("score")} · {formatDate(score.computedAt, lang)} · {score.overallScore}/100
                    </p>
                    <p>
                        {t("assessed")} · {score.assessmentCoverage}%
                    </p>
                    {history.length === 2 && (
                        <p className="rounded-xl bg-primary-soft p-3 dark:bg-primary/10">
                            {t("compareScope")} · {t("findings")} {history[1].openFindingCount} →{" "}
                            {history[0].openFindingCount}
                            {history[1].assessmentCoverage != null && history[0].assessmentCoverage != null && (
                                <>
                                    {" "}
                                    · {t("assessed")} {history[1].assessmentCoverage}% →{" "}
                                    {history[0].assessmentCoverage}%
                                </>
                            )}
                        </p>
                    )}
                    {history.map((h, i) => (
                        <p key={h.version}>
                            {t(i ? "previous" : "score")} · {formatDate(h.computedAt, lang)} ·{" "}
                            {t(
                                (["policy_change", "profile_update", "life_event", "manual", "cron"] as const).find(
                                    (k) => k === h.trigger,
                                ) ?? "unknown",
                            )}{" "}
                            · {t("findings")} {h.openFindingCount}
                            {!h.indeterminate && h.assessmentCoverage != null && h.assessmentCoverage >= 50
                                ? " · " + h.overallScore + "/100"
                                : ""}
                        </p>
                    ))}
                </>
            )}
            <Link className={link} href="/protection">
                {t("gaps")}
            </Link>
        </details>
    )
}
export function Revoke({ row, lang }: { row: Entry; lang: Lang }) {
    return (
        <>
            {row.recipientId && (
                <Form actionLabel="revoke">
                    <input type="hidden" name="action" value="revoke" />
                    <input type="hidden" name="id" value={row.id} />
                    <Check text={translator(lang)("revoke")} required name="revoke" />
                </Form>
            )}
            <Remove row={row} lang={lang} />
        </>
    )
}
export async function Family({ v, lang }: Props) {
    const t = translator(lang)
    const incoming = await received(v.userId, "calendar")
    const shared = incoming.length > 0 && (
        <section className={card}>
            <h2 className="font-semibold">{t("shared")}</h2>
            {incoming.map(
                (r) =>
                    r.details.kind === "calendar" && (
                        <p key={r.id}>
                            {r.owner} · {formatDate(r.details.date, lang)} · {r.details.title}{" "}
                            {r.details.done ? t("done") : ""}
                        </p>
                    ),
            )}
        </section>
    )
    if (!v.permission.family)
        return (
            <>
                {shared}
                <CalendarAccess v={v} lang={lang} />
                <Upgrade lang={lang} family />
            </>
        )
    const [wallets, audience] = await Promise.all([familyWalletsOf(v.userId), calendarRecipients(v.userId)])
    const recipients = audience.filter((o, i) => audience.findIndex((item) => item.id === o.id) === i)
    const rows = wallets.length
        ? await db.policy.findMany({
              where: familySharedPolicyWhere(wallets),
              select: {
                  id: true,
                  ownerUserId: true,
                  nickname: true,
                  insurerName: true,
                  policyNumber: true,
                  lineOfBusiness: true,
                  status: true,
                  startDate: true,
                  endDate: true,
                  acordData: true,
                  premiumAmount: true,
                  premiumCurrency: true,
              },
          })
        : []
    const visible = wallets.flatMap((w) =>
        selectPremiumBearingPolicies(rows.filter((p) => p.ownerUserId === w.ownerUserId)).policies.map((p) => ({
            ...p,
            owner: w.ownerLabel,
        })),
    )
    const titles = policyTitleLines(visible, lang)
    const expenses = totals(
        [...v.active, ...visible].flatMap((p) => {
            const amount = termPremium(p)
            return amount == null ? [] : [{ cents: Math.round(amount * 100), currency: premiumCurrencyOf(p) }]
        }),
    )
    const names = new Map(
        v.records.flatMap((row) => (row.details.kind === "member" ? [[row.id, row.details.name] as const] : [])),
    )
    const entries = v.records.filter((r) => r.kind === "calendar" || r.kind === "member")
    return (
        <>
            {shared}
            <CalendarAccess v={v} lang={lang} />
            <section className={card}>
                <h2 className="text-title font-semibold">{t("members")}</h2>
                <p>{t("calendarIntro")}</p>
                <p>{t("inviteHint")}</p>
                <Link className={link} href="/account/family">
                    {t("manageAccess")}
                </Link>
                <h3 className="font-semibold">{t("timeline")}</h3>
                {expenses.map((e) => (
                    <p key={e.currency}>
                        {t("policyTotal")} ·{" "}
                        {formatCurrency(e.cents / 100, lang, { currency: e.currency, decimals: 2 })}
                    </p>
                ))}
                {visible.map((p) => (
                    <div key={p.id}>
                        <Link className={link} href={"/wallet/" + p.id}>
                            {p.owner} · {titles.get(p.id)} · {formatDate(resolvePolicyLifecycle(p).endDate, lang)}
                        </Link>
                    </div>
                ))}
                {v.active.map((p) => (
                    <div key={p.id}>
                        <Link className={link} href={"/wallet/" + p.id}>
                            {p.label} · {formatDate(p.end, lang)}
                        </Link>
                        <p>
                            {v.benefits
                                .filter((b) => b.policy.id === p.id)
                                .map((b) => b.item.title[lang])
                                .join(" · ")}
                        </p>
                    </div>
                ))}
                <p>{t("accessNote")}</p>
            </section>
            {entries
                .sort((a, b) =>
                    (a.details.kind === "calendar" ? a.details.date : "").localeCompare(
                        b.details.kind === "calendar" ? b.details.date : "",
                    ),
                )
                .map((r) => (
                    <article className={card} key={r.id} id={"record-" + r.id}>
                        <p>
                            {v.active.find((p) => p.id === r.policyId)?.label} ·{" "}
                            {t(r.recipientId ? "calendar" : "private")}
                        </p>
                        {r.details.kind === "member" && (
                            <p>
                                {r.details.name} · {r.details.dependant ? t("dependant") : t("member")} ·{" "}
                                {r.details.note}
                            </p>
                        )}
                        {r.details.kind === "calendar" && (
                            <p>
                                {r.details.memberId && names.has(r.details.memberId) && (
                                    <strong>{names.get(r.details.memberId)} · </strong>
                                )}
                                {formatDate(r.details.date, lang)} · {r.details.title}{" "}
                                {r.details.done ? t("done") : ""}
                            </p>
                        )}
                        {r.details.kind === "calendar" && (
                            <Form actionLabel={r.details.done ? "reopenActivity" : "finishActivity"}>
                                <input type="hidden" name="action" value="complete" />
                                <input type="hidden" name="version" value={r.updatedAt.toISOString()} />
                                <input type="hidden" name="id" value={r.id} />
                                <input type="hidden" name="done" value={r.details.done ? "no" : "yes"} />
                            </Form>
                        )}
                        {r.policyId && r.details.kind === "member" && (
                            <details>
                                <summary className="cursor-pointer py-3">{t("editMember")}</summary>
                                <Form>
                                    <Meta row={r} policyId={r.policyId} kind="member" />
                                    <Field name="name" label={t("memberName")} value={r.details.name} required />
                                    <Check name="dependant" text={t("dependant")} on={r.details.dependant} />
                                    <Notes lang={lang} value={r.details.note} />
                                </Form>
                            </details>
                        )}
                        {r.policyId && r.details.kind === "calendar" && !r.details.done && (
                            <details>
                                <summary className="cursor-pointer py-3">{t("reschedule")}</summary>
                                <Form>
                                    <Meta row={r} policyId={r.policyId} kind="calendar" />
                                    <input type="hidden" name="title" value={r.details.title} />
                                    <input type="hidden" name="memberId" value={r.details.memberId ?? ""} />
                                    <Field
                                        name="date"
                                        type="date"
                                        label={t("date")}
                                        value={r.details.date}
                                        required
                                    />
                                    {r.recipientId && (
                                        <Check name="confirmShared" text={t("sharedDate")} required />
                                    )}
                                    <Notes lang={lang} notes={false} />
                                </Form>
                            </details>
                        )}
                        <Revoke row={r} lang={lang} />
                    </article>
                ))}
            {await Promise.all(
                v.active.map(async (p) => {
                    const members = entries.filter((row) => row.policyId === p.id && row.kind === "member")
                    const people = p.privateToOwner ? [] : recipients
                    return (
                        <section className={card} key={p.id}>
                            <h3 className="font-semibold">{p.label}</h3>
                            <details>
                                <summary className="cursor-pointer py-3">{t("member")}</summary>
                                <p>{t("memberNote")}</p>
                                <Form>
                                    <Meta kind="member" policyId={p.id} />
                                    <Field name="name" label={t("memberName")} required />
                                    <Check name="dependant" text={t("dependant")} />
                                    <Notes lang={lang} />
                                </Form>
                            </details>
                            <details>
                                <summary className="cursor-pointer py-3">{t("calendar")}</summary>
                                <p>{t("shareCalendar")}</p>
                                <Form>
                                    <Meta kind="calendar" policyId={p.id} />
                                    <Field name="title" label={t("activity")} required />
                                    <Field name="date" type="date" label={t("date")} value={v.today} required />
                                    {members.length > 0 && (
                                        <label className="block">
                                            {t("forMember")}
                                            <select name="memberId" className={input}>
                                                <option value="">{t("unassigned")}</option>
                                                {members.map((row) => (
                                                    <option key={row.id} value={row.id}>
                                                        {names.get(row.id)}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                    <Check name="done" text={t("done")} />
                                    <label className="block">
                                        {t("choose")}
                                        <select className={input} name="grant">
                                            <option value="">{t("private")}</option>
                                            {people.map((o) => (
                                                <option key={o.grant} value={o.grant}>
                                                    {o.label}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <Notes lang={lang} notes={false} />
                                </Form>
                            </details>
                        </section>
                    )
                }),
            )}
        </>
    )
}
