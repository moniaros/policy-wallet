import { AssistancePhone } from "@/components/wallet/AssistancePhone"
import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ChevronRight, LifeBuoy } from "lucide-react"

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
import { getBranchIcon } from "@/lib/insurance/branch-icons"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { getPolicyStatusView } from "@/lib/wallet/policy-status-view"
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

    const glyph = { Icon: getBranchIcon(normalizeBranch(policy.lineOfBusiness).id) }
    const status = getPolicyStatusView(policy, t)

    return (
        <div className="mx-auto w-full max-w-md px-4 py-6 sm:py-8 print:max-w-none">
            <Link href={`/wallet/${policy.id}`} className="pw-inline-action mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint print:hidden">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {copy.back}
            </Link>
            <div className="pw-card overflow-hidden" data-fact="policy.digitalCard">
                {/* The face of the card: what somebody at the roadside or a reception desk
                    asks to see. Ink, like the home's facts panel; plain on paper. */}
                <div className="bg-foreground p-5 text-background print:border-b print:border-black print:bg-transparent print:text-black sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                        <p className="text-caption font-medium opacity-80">{copy.title}</p>
                        <glyph.Icon className="h-6 w-6 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h1 className="mt-5 text-h3 font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{named.title}</h1>
                    {named.mark && <p className="mt-1 text-title font-semibold tabular-nums [overflow-wrap:anywhere]">{named.mark}</p>}
                    <p className="mt-1 text-sm opacity-80">{named.detail ?? copy.unknownInsurer}</p>
                    {(status.label || validity) && (
                        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
                            {status.label && <span className="rounded-full bg-background px-2.5 py-0.5 text-caption font-semibold text-foreground print:border print:border-black">{status.label}</span>}
                            {/* A card for cover that has ended must not say it is valid until a date gone by. */}
                            {validity && validity !== status.label && <p className="text-sm font-medium">{validity}</p>}
                        </div>
                    )}
                </div>
                <div className="pw-pad">
                    {policyNumber && (
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border pb-4">
                            <p className="min-w-0 [overflow-wrap:anywhere]">
                                <span className="block text-caption text-muted-foreground">{t.incident.policyNumber}</span>
                                <span className="block text-body font-semibold tabular-nums text-foreground">{policyNumber}</span>
                            </p>
                            <span className="shrink-0 print:hidden"><CopyNumber value={policyNumber} copy={t.incident} /></span>
                        </div>
                    )}
                    {phones.length > 0 ? (
                        <>
                            <ul className="mt-4 space-y-2">
                                {phones.map((p) => (
                                    <li key={p.kind}>
                                        <AssistancePhone label={t.offline.kinds[p.kind]} number={p.number} />
                                    </li>
                                ))}
                            </ul>
                            {/* Honest source line: a catalogue number did not come from the policy. */}
                            <p className="mt-3 text-caption text-muted-foreground">
                                {phones.some((p) => p.kind === "insurer") ? copy.numbersNoteInsurer : copy.numbersNote}
                            </p>
                        </>
                    ) : (
                        <p className="mt-4 text-sm text-muted-foreground">{copy.noNumbers}</p>
                    )}
                    {deadlines.length > 0 && (
                        <div className="mt-4 border-t border-border pt-4 text-sm">
                            <h2 className="font-semibold text-foreground">{t.incident.deadlineTitle}</h2>
                            {deadlines.map((line) => <p key={line} className="mt-1 leading-relaxed text-foreground">{line}</p>)}
                        </div>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2 print:hidden">
                        <ShareCardButton title={copy.title} copy={{ share: copy.share, print: copy.print, copied: copy.copied }} />
                    </div>
                </div>
            </div>
            {/* The emergency numbers and first steps live one tap away, and matter most
                on the card that has no number of its own. */}
            <Link href="/incident" className="pw-card group mt-3 flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary/40 print:hidden">
                <LifeBuoy className="h-5 w-5 shrink-0 text-status-danger" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">{t.incident.title}</span>
                    <span className="block text-caption text-muted-foreground">{t.incident.entryHint}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
        </div>
    )
}
