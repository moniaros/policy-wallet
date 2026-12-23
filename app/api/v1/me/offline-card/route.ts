import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { withApiGuard } from "@/lib/api-guard"
import { createApiResponse } from "@/lib/api-utils"
import { db } from "@/lib/db"
import { NON_LIVE_POLICY_STATUSES, resolvePolicyLifecycle } from "@/lib/policy-status"
import { offlineCardRows } from "@/lib/wallet/offline-card"
import { offlineCopy } from "@/lib/wallet/offline-copy"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"

const ENDED_KEPT_DAYS = 365

/**
 * Spec v2 §18.1: the roadside numbers, as a small JSON the service worker
 * caches (public/sw.js) so /offline can show them with no connection. Own
 * policies only — a cached copy must never outlive a family membership.
 */
export const GET = withApiGuard({ auth: { mode: "user" } }, async ({ auth }) => {
    const policies = await db.policy.findMany({
        where: { ownerUserId: auth!.dbUser.id, status: { notIn: [...NON_LIVE_POLICY_STATUSES] } },
        select: { id: true, insurerName: true, nickname: true, policyNumber: true, lineOfBusiness: true, endDate: true, acordData: true },
        orderBy: { endDate: "asc" },
    })
    const catalogue = await loadCatalogueInsurers()
    const language = resolveUserLanguage(auth!.dbUser.preferredLanguage)
    const response = createApiResponse({
        language,
        // Existing workers read copy. The second dictionary lets an offline
        // navigation switch languages without storing a second personal card.
        copy: offlineCopy(language),
        alternateCopy: offlineCopy(language === "el" ? "en" : "el"),
        generatedAt: new Date().toISOString(),
        // Long-ended policies only push the ones in force down a small screen.
        rows: offlineCardRows(policies.filter((p) => (resolvePolicyLifecycle(p).daysUntilExpiry ?? 0) >= -ENDED_KEPT_DAYS), (name) => matchVerifiedCallCentre(catalogue, name)),
    })
    response.headers.set("Cache-Control", "private, no-store")
    return response
})
