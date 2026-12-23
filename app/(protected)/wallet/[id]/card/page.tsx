import { AssistancePhone } from "@/components/wallet/AssistancePhone"
import { notFound } from "next/navigation"
import Link from "next/link"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { getPolicyAccess } from "@/lib/policy-access"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { CopyNumber } from "@/components/incident/CopyNumber"
import { claimDeadlineLine, claimDeadlines } from "@/lib/wallet/claim-deadlines"
import { displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { policyTitle } from "@/lib/wallet/policy-title"
import { offlineCardRows } from "@/lib/wallet/offline-card"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"
import { formatDate } from "@/lib/i18n/format"
import { ShareCardButton } from "./ShareCardButton"

/**
 * Spec v2 §15 «digital card»: one screen with what a person shows at the
 * roadside or the clinic — the policy's identity, its period, and the numbers
 * the document itself states. Printable and shareable; nothing rendered here
 * that the policy page does not already show, and identity only through
 * lib/wallet/policy-identity.
 */
export default async function DigitalCardPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const { dbUser } = await getAuthenticatedUser()
    const access = await getPolicyAccess(id, { id: dbUser.id, roles: dbUser.roles })
    if (!access.exists || !access.canRead) notFound()

    const policy = await db.policy.findUnique({
        where: { id },
        select: { id: true, insurerName: true, policyNumber: true, lineOfBusiness: true, status: true, startDate: true, endDate: true, acordData: true, nickname: true },
    })
    if (!policy) notFound()

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)
    const copy = t.wallet.policyCard
    const lifecycle = resolvePolicyLifecycle(policy)
    const named = policyTitle(policy, language)
    const policyNumber = displayPolicyNumber(policy.policyNumber)
    const deadlines = claimDeadlines(policy.acordData, language).map(claimDeadlineLine)
    const catalogue = await loadCatalogueInsurers()
    const phones = offlineCardRows([policy], (name) => matchVerifiedCallCentre(catalogue, name))[0]?.phones ?? []
    const endDate = lifecycle.endDate ? formatDate(lifecycle.endDate, language) : null
    const over = lifecycle.status === "expired" || lifecycle.status === "cancelled"
    const validity = lifecycle.status === "cancelled"
        ? copy.cancelled
        : !endDate
          ? null
          : lifecycle.status === "upcoming" && policy.startDate
            ? copy.validFrom.replace("{start}", formatDate(policy.startDate, language)).replace("{date}", endDate)
            : (over ? t.incident.endedOn : copy.validUntil).replace("{date}", endDate)

    return (
        <div className="mx-auto w-full max-w-md px-4 py-6 print:max-w-none">
            <div className="pw-card pw-pad" data-fact="policy.digitalCard">
                <p className="pw-kicker">{copy.title}</p>
                <h1 className="mt-1 text-title font-semibold text-foreground">{[named.title, named.mark].filter(Boolean).join(" · ")}</h1>
                <p className="text-sm text-muted-foreground">{named.detail ?? copy.unknownInsurer}</p>
                {/* A card for cover that has ended must not say it is valid until a date gone by. */}
                {validity && (
                    <p className={over ? "mt-2 text-sm font-semibold text-status-danger" : "mt-2 text-sm text-foreground"}>{validity}</p>
                )}
                {policyNumber && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-muted px-4 py-3">
                        <p className="min-w-0 [overflow-wrap:anywhere]">
                            <span className="block text-caption text-muted-foreground">{t.incident.policyNumber}</span>
                            <span className="block font-semibold tabular-nums text-foreground">{policyNumber}</span>
                        </p>
                        <span className="shrink-0 print:hidden"><CopyNumber value={policyNumber} copy={t.incident} /></span>
                    </div>
                )}
                {phones.length > 0 ? (
                    <ul className="mt-4 space-y-2">
                        {phones.map((p) => (
                            <li key={p.kind}>
                                <AssistancePhone label={t.offline.kinds[p.kind]} number={p.number} />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-4 text-sm text-muted-foreground">{copy.noNumbers}</p>
                )}
                {/* Honest source line: a catalogue number did not come from the policy. */}
                <p className="mt-4 text-caption text-muted-foreground">
                    {phones.some((p) => p.kind === "insurer") ? copy.numbersNoteInsurer : copy.numbersNote}
                </p>
                {deadlines.length > 0 && (
                    <div className="mt-4 border-t border-border pt-4 text-sm">
                        <h2 className="font-semibold text-foreground">{t.incident.deadlineTitle}</h2>
                        {deadlines.map((line) => <p key={line} className="mt-1 leading-relaxed text-foreground">{line}</p>)}
                    </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2 print:hidden">
                    <ShareCardButton title={copy.title} copy={{ share: copy.share, print: copy.print, copied: copy.copied }} />
                    <Link href={`/wallet/${policy.id}`} className="pw-soft-button">{copy.back}</Link>
                </div>
            </div>
        </div>
    )
}
