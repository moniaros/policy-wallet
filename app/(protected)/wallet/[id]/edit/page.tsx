export const runtime = 'nodejs'

import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { needsScheduleReview } from "@/lib/wallet/policy-identity"
import { scheduleDraft } from "@/lib/wallet/schedule-draft"
import { createAdminClient } from "@/lib/supabase/admin"
import { readLocalText } from "@/lib/ingestion/document-gate"
import { db } from "@/lib/db"
import { notFound, redirect } from "next/navigation"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { sanitizeReturnPath } from "@/lib/navigation/return-to"
import { EditPolicyForm } from "@/components/wallet/EditPolicyForm"
import { getTranslations } from "@/lib/i18n"
import { ArrowLeft } from "lucide-react"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import Link from "next/link"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

interface Props {
    params: Promise<{ id: string }>
    searchParams?: Promise<{ returnTo?: string }>
}

async function recoverSchedule(policyId: string, ownerId: string) {
    const docs = await db.policyDocument.findMany({
        where: { policyId, supersededById: null },
        select: { id: true, uploadedByUserId: true, storageBucket: true, storageKey: true, mimeType: true, validationJson: true },
        take: 2,
    })
    if (docs.length !== 1) return null
    const [doc] = docs
    if (doc.uploadedByUserId !== ownerId || !doc.storageBucket || !doc.storageKey || doc.mimeType !== "application/pdf") return null
    if ((doc.validationJson as { documentType?: string } | null)?.documentType !== "insurance_policy") return null
    const { data } = await createAdminClient().storage.from(doc.storageBucket).download(doc.storageKey)
    if (!data) return null
    const local = await readLocalText(Buffer.from(await data.arrayBuffer()), doc.mimeType)
    return scheduleDraft(local)
}

export default async function EditPolicyPage({ params, searchParams }: Props) {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) redirect("/auth/signin")

    const { id } = await params
    const { returnTo } = (await searchParams) ?? {}
    const policy = await db.policy.findUnique({
        where: { id }
    })

    if (!policy) notFound()

    // Authorization: owner, or an active policy-scoped edit/manage grant
    // (agent-managed policies).
    const { getPolicyAccess } = await import("@/lib/policy-access")
    const access = await getPolicyAccess(id, {
        id: authResult.dbUser.id,
        roles: authResult.dbUser.roles,
    })
    if (!access.canWrite) {
        redirect("/wallet")
    }

    // Only allow same-origin relative return targets (shared guard).
    const safeReturnTo = sanitizeReturnPath(returnTo) ?? undefined

    const preferredLanguage = resolveUserLanguage(authResult.dbUser.preferredLanguage)
    const t = getTranslations(preferredLanguage)
    
    const needsReview = needsScheduleReview(policy)
    const draft = needsReview && access.isOwner
        ? await recoverSchedule(id, authResult.dbUser.id).catch(() => null)
        : null

    // Sanitize Decimal to number/string for client component
    const sanitizedPolicy = {
        ...policy,
        policyNumber: draft?.policyNumber ?? policy.policyNumber,
        startDate: needsReview ? draft?.startDate ?? null : policy.startDate,
        endDate: needsReview ? draft?.endDate ?? null : resolvePolicyLifecycle(policy).endDate ?? policy.endDate,
        premiumAmount: policy.premiumAmount != null ? Number(policy.premiumAmount) : draft?.premiumAmount,
        premiumCurrency: policy.premiumAmount != null ? policy.premiumCurrency : draft?.premiumCurrency ?? policy.premiumCurrency,
    }

    return (
        <WorkspacePage
            title={t.wallet.editPolicyForm.title}
            back={
                <Link href={safeReturnTo ?? `/wallet/${id}`} className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {t.common.back}
                </Link>
            }
        >
            <div className="pw-card pw-pad max-w-2xl">
                {needsReview && <div className="mb-4 rounded-xl bg-primary-soft p-4 text-sm">
                    <p>{t.wallet.reviewSchedule}</p>
                    <Link href={`/wallet/${id}?section=documents#documents`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-semibold underline">
                        {t.wallet.openOriginal}
                    </Link>
                </div>}
                <EditPolicyForm
                    policy={sanitizedPolicy}
                    currencies={Intl.supportedValuesOf("currency")}
                    viewerId={authResult.dbUser.id}
                    t={t}
                    returnTo={safeReturnTo}
                />
            </div>
        </WorkspacePage>
    )
}

