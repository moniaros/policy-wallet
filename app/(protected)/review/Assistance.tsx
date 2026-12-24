import Link from "next/link"
import { channels } from "@/lib/review/rules"
import { translator } from "@/lib/i18n/review"
import { formatDate } from "@/lib/i18n/format"
import { claimDeadlineLine, claimDeadlines } from "@/lib/wallet/claim-deadlines"
import { offlineCardRows } from "@/lib/wallet/offline-card"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"
import { asksAbout, explore, scenarios } from "@/lib/review/scenarios"
import { stages, incidents } from "@/lib/review/rules"
import { card, link, Field, Meta, Notes, Select, Remove, Check, Upgrade, input, type Props } from "./UI"
import { Form, Attachment, CasePackage } from "./Form"
import { PolicyQA } from "@/components/wallet/PolicyQA"

export async function Assistance({
    v,
    lang,
    view,
    topic,
    policyId,
}: Props & { view: "claim" | "scenario"; topic?: string; policyId?: string }) {
    const t = translator(lang)
    const catalogue = view === "scenario" ? [] : await loadCatalogueInsurers().catch(() => [])
    const phones = offlineCardRows(view === "scenario" ? [] : v.active, (name) =>
        matchVerifiedCallCentre(catalogue, name),
    )
    const scenario = scenarios.find((k) => k === topic) ?? scenarios[0]
    // From the incident guide: that policy first, its new record open and typed.
    const incident = incidents.find((k) => k === topic)
    const policies =
        view === "scenario"
            ? v.active.filter((p) => asksAbout(scenario, p.lineOfBusiness))
            : [...v.active].sort((a, b) => Number(b.id === policyId) - Number(a.id === policyId))
    // One or two read as they are; a longer list is rows to pick from, not a full card for each.
    const folded = policies.length > 2
    return (
        <>
            {view === "scenario" && (
                <>
                    <nav aria-label={t("scenario")} className="grid gap-2 sm:grid-cols-2">
                        {scenarios.map((k) => (
                            <Link
                                aria-current={k === scenario ? "page" : undefined}
                                className={`flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-semibold [overflow-wrap:anywhere] hover:underline ${
                                    k === scenario ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                                }`}
                                key={k}
                                href={"/review?view=scenario&topic=" + k}
                            >
                                {t(k)}
                            </Link>
                        ))}
                    </nav>
                    <p>{t("verify")}</p>
                </>
            )}
            {view === "claim" && <p>{t("personal")}</p>}
            {v.active.length > 0 && policies.length === 0 && <p>{t("scenarioNone")}</p>}
            {policies.map((p) => {
                const numbers = phones.find((row) => row.id === p.id)?.phones ?? []
                const path = "/wallet/" + p.id
                const evidence = explore(view === "scenario" ? p.acordData : null, lang, scenario)
                const doc = p.documents.find((d) => d.id === evidence.source)
                const historyMissing = !!evidence.source && !doc
                const deadlines = claimDeadlines(p.acordData, lang).map(claimDeadlineLine)
                const cases = v.records.filter((r) => r.policyId === p.id && r.kind === "claim")
                const name = (
                    <div className="min-w-0 flex-1">
                        <h2 className="text-title font-semibold">{p.label}</h2>
                        {p.detail && !p.label.includes(p.detail) && <p className="text-muted-foreground">{p.detail}</p>}
                    </div>
                )
                const body = (
                    <>
                        {view !== "scenario" && (
                            <>
                                {p.policyNumber && !p.label.endsWith("(" + p.policyNumber + ")") && p.label !== p.policyNumber && (
                                    <p>
                                        {t("policyNumber")} · {p.policyNumber}
                                    </p>
                                )}
                                {!numbers.length && <p>{t("noPhone")}</p>}
                                {numbers.map((n, i) => {
                                    const number = n.number.replace(/[ .()-]/g, "")
                                    return /^\+?\d{3,15}$/.test(number) ? (
                                        <div key={i}>
                                            <a className="pw-primary-button" href={"tel:" + number}>
                                                {t(n.kind)} · {n.number}
                                            </a>
                                        </div>
                                    ) : (
                                        <p key={i}>{t("noPhone")}</p>
                                    )
                                })}
                                <Link href={path + "#agent"} className={link}>
                                    {t("contact")}
                                </Link>
                            </>
                        )}
                        {view === "scenario" && (
                            <>
                                {(!evidence.rows.length ||
                                    historyMissing ||
                                    evidence.rows.some((r) => r.partial || !r.source || !doc)) && (
                                    <p>{t("uncertain")}</p>
                                )}
                                <p>{t((scenario + "Check") as `${typeof scenario}Check`)}</p>
                                {!historyMissing &&
                                    evidence.rows.map((r, i) => (
                                        <div
                                            key={i}
                                            className="space-y-1 rounded-xl bg-primary-soft p-3 dark:bg-primary/10"
                                        >
                                            <strong>
                                                {r.name} · {t(r.partial ? "unknown" : r.status)}
                                            </strong>
                                            {r.explanation && <p>{r.explanation}</p>}
                                            {(!doc || !r.source) && <p>{t("sourceChanged")}</p>}
                                            <p>
                                                {t("limit")} · {r.limit || t("unknown")}
                                            </p>
                                            <p>
                                                {t("excess")} · {r.deductible || t("unknown")}
                                            </p>
                                            {doc && r.source && (
                                                <blockquote>
                                                    {r.source.snippet}{" "}
                                                    {(r.source.verifiedPage || r.source.page) && (
                                                        <span>
                                                            {t("page")} {r.source.verifiedPage || r.source.page}
                                                        </span>
                                                    )}
                                                </blockquote>
                                            )}
                                        </div>
                                    ))}
                                <p>
                                    {t("exclusions")} ·{" "}
                                    {(!historyMissing && evidence.exclusions.join(" · ")) || t("unknown")}
                                </p>
                                {doc && (
                                    <a href={"/api/v1/policies/" + p.id + "/documents/" + doc.id} className={link}>
                                        {t("source")}
                                    </a>
                                )}
                                {v.permission.paid && p.documents.length > 0 && (
                                    <details>
                                        <summary className="cursor-pointer py-3">{t("askFollow")}</summary>
                                        <p>{t("aiHint")}</p>
                                        <PolicyQA
                                            scenario
                                            policyId={p.id}
                                            tier={v.permission.family ? "pro" : "plus"}
                                            lineOfBusiness={p.lineOfBusiness}
                                        />
                                    </details>
                                )}
                            </>
                        )}
                        <p>
                            {t("terms")} · {deadlines.join(" · ") || t("unknown")}
                        </p>
                        <Link className={link} href={path + "?section=claims#claims"}>
                            {t("viewPolicy")}
                        </Link>
                        {view === "claim" &&
                            v.permission.paid &&
                            [...cases, undefined].map((row) => {
                                const d = row?.details.kind === "claim" ? row.details : null
                                const evidence = row
                                    ? v.records.flatMap((entry) =>
                                          entry.details.kind === "claimFile" &&
                                          entry.details.caseId === row.id &&
                                          entry.policyId === p.id
                                              ? [{ entry, title: entry.details.title }]
                                              : [],
                                      )
                                    : []
                                const tasks = ["photos", "receipt", "contact", "terms"] as const
                                return (
                                    <details
                                        id={row ? "record-" + row.id : undefined}
                                        key={row?.id ?? "add"}
                                        open={!row && !!incident && p.id === policyId}
                                        className="border-t border-border"
                                    >
                                        <summary className="cursor-pointer py-4 font-semibold">
                                            {d
                                                ? [t(d.incident), formatDate(d.date, lang), t(d.stage)].join(" · ")
                                                : t("newClaim")}
                                        </summary>
                                        {d && (
                                            <CasePackage
                                                ids={[
                                                    ...(row?.hasFile ? [row.id] : []),
                                                    ...evidence.map((file) => file.entry.id),
                                                ]}
                                                text={[
                                                    p.label,
                                                    p.policyNumber,
                                                    t("personal"),
                                                    t(d.incident),
                                                    d.date,
                                                    d.location,
                                                    t(d.stage),
                                                    ...deadlines,
                                                    d.note,
                                                    ...(d.contacts ?? []).map((c) =>
                                                        [c.date, t(c.channel), c.summary].join(" · "),
                                                    ),
                                                    ...tasks.map(
                                                        (k) =>
                                                            (d.checklist.includes(k) ? "[x] " : "[ ] ") +
                                                            t(k === "receipt" ? "proof" : k),
                                                    ),
                                                    d.due,
                                                    ...evidence.map(
                                                        (file, i) =>
                                                            String(i + (row?.hasFile ? 2 : 1)) + " · " + file.title,
                                                    ),
                                                ]
                                                    .filter(Boolean)
                                                    .join("\n")}
                                            />
                                        )}
                                        {row?.hasFile && <Attachment id={row.id} />}
                                        {!!d?.contacts?.length && (
                                            <section>
                                                <h3 className="font-semibold">{t("contactHistory")}</h3>
                                                <ol className="divide-y divide-border">
                                                    {[...d.contacts]
                                                        .sort((a, b) => a.date.localeCompare(b.date))
                                                        .map((c, i) => (
                                                            <li className="py-2 [overflow-wrap:anywhere]" key={i}>
                                                                <p>
                                                                    {formatDate(c.date, lang)} · {t(c.channel)}
                                                                </p>
                                                                <p>{c.summary}</p>
                                                            </li>
                                                        ))}
                                                </ol>
                                            </section>
                                        )}
                                        <Form>
                                            <Meta row={row} policyId={p.id} kind="claim" />
                                            <Select
                                                name="incident"
                                                label="incident"
                                                lang={lang}
                                                options={incidents}
                                                value={d?.incident ?? incident}
                                            />
                                            <Field
                                                name="date"
                                                label={t("date")}
                                                type="date"
                                                max={v.today}
                                                value={d?.date ?? v.today}
                                                required
                                            />
                                            <Field
                                                name="location"
                                                label={t("location")}
                                                value={d?.location}
                                                required
                                            />
                                            <Select
                                                name="stage"
                                                label="stage"
                                                lang={lang}
                                                options={stages}
                                                value={d?.stage}
                                            />
                                            <fieldset>
                                                <legend>{t("checklist")}</legend>
                                                {tasks.map((k) => (
                                                    <Check
                                                        key={k}
                                                        name="checklist"
                                                        value={k}
                                                        on={d?.checklist.includes(k)}
                                                        text={t(k === "receipt" ? "proof" : k)}
                                                    />
                                                ))}
                                            </fieldset>
                                            {v.permission.family && (
                                                <>
                                                    <Field
                                                        name="due"
                                                        label={t("due")}
                                                        type="date"
                                                        value={d?.due && d.due >= v.today ? d.due : ""}
                                                        min={v.today}
                                                    />
                                                    <p>{t("claimFiles")}</p>
                                                </>
                                            )}
                                            <label className="block">
                                                {t("note")}
                                                <textarea
                                                    name="note"
                                                    maxLength={800}
                                                    className={input}
                                                    defaultValue={d?.note}
                                                />
                                            </label>
                                            {(d?.contacts?.length ?? 0) < 100 ? (
                                                <details key={row?.updatedAt.toISOString()}>
                                                    <summary className="cursor-pointer py-3">
                                                        {t("logContact")}
                                                    </summary>
                                                    <Field
                                                        name="contactDate"
                                                        type="date"
                                                        label={t("date")}
                                                        max={v.today}
                                                        value={v.today}
                                                    />
                                                    <Select
                                                        label="channel"
                                                        options={channels}
                                                        lang={lang}
                                                        name="channel"
                                                    />
                                                    <label className="block">
                                                        {t("log")}
                                                        <textarea
                                                            name="contactSummary"
                                                            maxLength={800}
                                                            className={input}
                                                        />
                                                    </label>
                                                </details>
                                            ) : (
                                                <p>{t("logLimit")}</p>
                                            )}
                                            <Notes lang={lang} notes={false} attachment={v.permission.family} />
                                        </Form>
                                        {evidence.map(({ entry, title }) => (
                                            <div key={entry.id} className="border-t py-2">
                                                <p>{title}</p>
                                                <Attachment id={entry.id} />
                                                <Remove row={entry} lang={lang} />
                                            </div>
                                        ))}
                                        {row && v.permission.family && evidence.length < 9 && (
                                            <details>
                                                <summary className="cursor-pointer py-3">{t("claimFile")}</summary>
                                                <Form>
                                                    <Meta policyId={p.id} kind="claimFile" />
                                                    <input type="hidden" name="caseId" value={row.id} />
                                                    <Field name="title" label={t("claimFile")} required />
                                                    <Notes lang={lang} notes={false} attachment />
                                                </Form>
                                            </details>
                                        )}
                                        {row && <Remove row={row} lang={lang} />}
                                    </details>
                                )
                            })}
                    </>
                )
                return (
                    <article className={card} key={p.id}>
                        {folded ? (
                            <details open={p.id === policyId || cases.length > 0}>
                                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">{name}</summary>
                                <div className="mt-3 space-y-3">{body}</div>
                            </details>
                        ) : (
                            <>
                                {name}
                                {body}
                            </>
                        )}
                    </article>
                )
            })}
            {view === "scenario" && (
                <Link href="/review?view=claim" className={link}>
                    {t("claim")}
                </Link>
            )}
            {!v.permission.paid && (
                <Upgrade lang={lang} message={view === "claim" ? "previewClaim" : "previewScenario"} />
            )}
        </>
    )
}
