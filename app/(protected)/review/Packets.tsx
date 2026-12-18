import Link from "next/link"
import { formatDate } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/review"
import { targets, received } from "@/lib/review/permissions"
import { renewalReview } from "@/lib/review/renewal"
import { topics } from "@/lib/review/rules"
import { PacketDraft } from "./PacketDraft"
import { Revoke } from "./Family"
import { Form, Attachment } from "./Form"
import { card, input, link, Meta, Notes, Field, Select, Upgrade, type Props, type Lang } from "./UI"

export async function Packets({ v, lang }: Props) {
    const t = translator(lang)
    const packets = v.records.filter((r) => r.kind === "packet")
    return (
        <>
            <p>
                {t("agentOnly")} {t("accessNote")}
            </p>
            {packets.map(
                (row) =>
                    row.details.kind === "packet" && (
                        <article key={row.id} className={card} id={"record-" + row.id}>
                            <h2 className="font-semibold">
                                {t(row.details.topic)} · {row.recipientId ? t("share") : t("private")}
                            </h2>
                            <p className="whitespace-pre-line">{row.details.note}</p>
                            {row.details.due && (
                                <p>
                                    {t("follow")} · {formatDate(row.details.due, lang)}
                                </p>
                            )}
                            {row.details.reply && (
                                <p>
                                    {t("reply")} · {row.details.reply}
                                    {row.details.progress && (
                                        <span className="block">{t(row.details.progress)}</span>
                                    )}
                                </p>
                            )}
                            {row.hasFile && <Attachment id={row.id} />}
                            <Revoke row={row} lang={lang} />
                        </article>
                    ),
            )}
            {!v.permission.advice ? (
                <Upgrade message="previewAdvisor" lang={lang} family />
            ) : (
                await Promise.all(
                    v.active.map(async (p) => {
                        const options = await targets(v.userId, p.id, "packet")
                        const report = renewalReview(p.documents, p.policyNumber, lang)
                        return (
                            <section key={p.id} className={card}>
                                <h2 className="font-semibold">{p.label}</h2>
                                {!options.length ? (
                                    <>
                                        <p>{t("noneShared")}</p>
                                        <Link className={link} href="/agent">
                                            {t("contact")}
                                        </Link>
                                    </>
                                ) : (
                                    <Form>
                                        <Meta kind="packet" policyId={p.id} />
                                        <label className="block">
                                            {t("choose")}
                                            <select name="grant" className={input} required defaultValue="">
                                                <option value="">{t("choose")}</option>
                                                {options.map((o) => (
                                                    <option key={o.grant} value={o.grant}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <PacketDraft
                                            lang={lang}
                                            options={topics}
                                            style={input}
                                            defaults={{
                                                renewal: [report.summary, ...report.questions]
                                                    .join("\n")
                                                    .slice(0, 800),
                                                report: [
                                                    report.summary,
                                                    ...report.changes,
                                                    t("basis"),
                                                    ...report.questions,
                                                ]
                                                    .join("\n")
                                                    .slice(0, 800),
                                                question: t("askLimits"),
                                                prevention: t("preventionAsk"),
                                                gap: t("gapAsk"),
                                                claim: t("claimAsk"),
                                            }}
                                        >
                                            <Field name="due" label={t("due")} type="date" min={v.today} />
                                            <Notes lang={lang} notes={false} attachment />
                                        </PacketDraft>
                                        <p>{t("agentOnly")}</p>
                                    </Form>
                                )}
                            </section>
                        )
                    }),
                )
            )}
        </>
    )
}
export async function Inbox({ userId, lang }: { userId: string; lang: Lang }) {
    const items = await received(userId, "packet")
    const order = (row: (typeof items)[number]) =>
        row.details.kind === "packet" && (!row.details.reply || row.details.progress === "discuss")
            ? (row.details.due ?? "9998")
            : "9999"
    items.sort((a, b) => order(a).localeCompare(order(b)))
    if (!items.length) return null
    const t = translator(lang)
    return (
        <details className={card} id="customer-reviews">
            <summary className="cursor-pointer py-3 font-semibold">
                {t("agentInbox")} · {items.length}
            </summary>
            {items.map(
                (row) =>
                    row.details.kind === "packet" && (
                        <article key={row.id} className="space-y-2 border-t border-border py-3">
                            <h3 className="font-semibold">
                                {row.owner} · {t(row.details.topic)}
                            </h3>
                            <p className="whitespace-pre-line">{row.details.note}</p>
                            {row.details.due && (
                                <p>
                                    {t("follow")} · {formatDate(row.details.due, lang)}
                                </p>
                            )}
                            {row.hasFile && <Attachment id={row.id} />}
                            <Form>
                                <input type="hidden" name="id" value={row.id} />
                                <input type="hidden" name="action" value="reply" />
                                <input type="hidden" name="version" value={row.updatedAt.toISOString()} />
                                <Select
                                    lang={lang}
                                    name="progress"
                                    label="sharedProgress"
                                    options={["discuss", "finished"]}
                                    value={row.details.progress ?? "finished"}
                                />
                                <label className="block">
                                    {t("reply")}
                                    <textarea
                                        name="reply"
                                        className={input}
                                        required
                                        maxLength={800}
                                        defaultValue={row.details.reply}
                                    />
                                </label>
                            </Form>
                        </article>
                    ),
            )}
        </details>
    )
}
