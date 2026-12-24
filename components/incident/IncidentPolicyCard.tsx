import Link from "next/link"
import { CalendarClock, ChevronDown, Phone } from "lucide-react"
import type { Translations } from "@/contexts/LanguageContext"
import { AssistancePhone } from "@/components/wallet/AssistancePhone"
import type { IncidentPolicyView } from "@/lib/incidents/guide"
import { formatDate } from "@/lib/i18n/format"
import { assistancePhoneHref } from "@/lib/wallet/assistance-phone"
import { CopyNumber } from "./CopyNumber"

const STATUS_COPY = { in: "statusIn", out: "statusOut", unknown: "statusUnknown" } as const

/**
 * One policy, in the order a person at the scene needs it: whom to call, the number
 * they will ask for, how long there is to report it, and what it says about this.
 */
export function IncidentPolicyCard({
    policy,
    ended = false,
    folded = false,
    t,
    language,
}: {
    policy: IncidentPolicyView
    ended?: boolean
    /** One of several that could apply: a row to pick, instead of a full card for every car. */
    folded?: boolean
    t: Translations
    language: "el" | "en"
}) {
    const copy = t.incident
    const [first, ...others] = policy.phones
    const firstHref = assistancePhoneHref(first?.number)
    const heading = `incident-policy-${policy.id}`
    const name = (
        <>
            <h3 id={heading} className="text-title font-semibold text-foreground">
                {policy.title}
                {policy.mark && <span className="font-normal text-muted-foreground"> · {policy.mark}</span>}
            </h3>
            {(policy.detail || folded) && (
                <p className="mt-0.5 text-sm text-muted-foreground">
                    {/* Two cars at one insurer read the same until the number tells them apart. */}
                    {[policy.detail, folded && !policy.mark ? policy.number : null].filter(Boolean).join(" · ")}
                </p>
            )}
            {policy.sharedBy && (
                <p className="mt-0.5 text-caption text-muted-foreground">
                    {t.wallet.fromFamilyMember.replace("{name}", policy.sharedBy)}
                </p>
            )}
        </>
    )
    const body = (
        <>
            {ended && policy.endDate && (
                <div className="mt-3 rounded-xl border border-status-warning-edge bg-status-warning-tint p-3 text-sm">
                    <p className="font-semibold text-status-warning">
                        {copy.endedOn.replace("{date}", formatDate(policy.endDate, language))}
                    </p>
                    <p className="mt-1 text-foreground">{copy.endedNote}</p>
                </div>
            )}

            <div className="mt-4 space-y-2">
                {first && firstHref ? (
                    <a href={firstHref} className="pw-primary-button min-h-12 w-full flex-wrap gap-x-2 whitespace-normal text-center">
                        <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t.offline.kinds[first.kind]}</span>
                        <bdi dir="ltr" className="tabular-nums">{first.number}</bdi>
                    </a>
                ) : first ? (
                    <AssistancePhone label={t.offline.kinds[first.kind]} number={first.number} />
                ) : (
                    <p className="text-sm text-foreground">{copy.phoneUnknown}</p>
                )}
                {others.map((phone) => (
                    <AssistancePhone key={phone.kind} label={t.offline.kinds[phone.kind]} number={phone.number} />
                ))}
                {policy.phones.some((phone) => phone.kind === "insurer") && (
                    <p className="text-caption text-muted-foreground">{copy.phoneFromInsurer}</p>
                )}
            </div>

            <div className="mt-4 border-t border-border pt-4">
                {policy.number ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        <p className="min-w-0">
                            <span className="block text-caption text-muted-foreground">{t.incident.policyNumber}</span>
                            <span className="block font-semibold tabular-nums text-foreground">{policy.number}</span>
                        </p>
                        <CopyNumber value={policy.number} copy={copy} />
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">{copy.numberUnknown}</p>
                )}
            </div>

            <div className="mt-4 border-t border-border pt-4">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <CalendarClock className="h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
                    {copy.deadlineTitle}
                </h4>
                {policy.deadlines.length > 0 ? (
                    <>
                        <ul className="mt-2 space-y-2">
                            {policy.deadlines.map((deadline) => (
                                <li key={`${deadline.limit} ${deadline.text}`} className="text-sm leading-relaxed text-foreground">
                                    {deadline.limit && <strong className="block text-body">{deadline.limit}</strong>}
                                    {deadline.text}
                                </li>
                            ))}
                        </ul>
                        <p className="mt-2 text-caption text-muted-foreground">{copy.deadlineSource}</p>
                    </>
                ) : (
                    <p className="mt-2 text-sm leading-relaxed text-foreground">{copy.deadlineUnknown}</p>
                )}
            </div>

            {/* Closed: at the scene the call and the deadline come first, the cover later. */}
            <details className="group mt-4 border-t border-border">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                    {copy.mentionsTitle}
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                {policy.mentions.length > 0 ? (
                    <>
                        <p className="text-caption text-muted-foreground">{copy.mentionsLead}</p>
                        <ul className="mt-2 divide-y divide-border">
                            {policy.mentions.map((mention, index) => (
                                <li key={index} className="py-2 text-sm">
                                    <p className="font-medium text-foreground">{mention.name}</p>
                                    <p className="text-caption text-muted-foreground">
                                        {[
                                            copy[STATUS_COPY[mention.status]],
                                            mention.limit && `${copy.limit}: ${mention.limit}`,
                                            mention.deductible && `${copy.deductible}: ${mention.deductible}`,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </p>
                                </li>
                            ))}
                        </ul>
                        {policy.moreMentions > 0 && (
                            <p className="mt-1 text-sm text-foreground">
                                {policy.moreMentions === 1 ? copy.mentionsMoreOne : copy.mentionsMore.replace("{count}", String(policy.moreMentions))}
                            </p>
                        )}
                    </>
                ) : (
                    <p className="text-sm leading-relaxed text-foreground">
                        {policy.coverRead ? copy.mentionsNone : copy.mentionsUnread}
                    </p>
                )}
            </details>

            <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/wallet/${policy.id}?section=claims#claims`} className="pw-soft-button">
                    {copy.openPolicy}
                </Link>
                <Link href={`/wallet/${policy.id}/card`} className="pw-soft-button">
                    {copy.openCard}
                </Link>
            </div>
        </>
    )
    return (
        <article className="pw-card pw-pad min-w-0 [overflow-wrap:anywhere]" aria-labelledby={heading}>
            {folded ? (
                <details className="group/policy">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                        <div className="min-w-0 flex-1">{name}</div>
                        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open/policy:rotate-180" aria-hidden="true" />
                    </summary>
                    {body}
                </details>
            ) : (
                <>{name}{body}</>
            )}
        </article>
    )
}
