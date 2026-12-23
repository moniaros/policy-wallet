import { getPendingActionItems } from "@/app/(protected)/tasks/actions"
import { db } from "@/lib/db"
import { gapsOnActiveCoverage } from "@/lib/gaps/gap-universe"
import { readLiveGapRows } from "@/lib/gaps/gap-rows"
import { getTranslations } from "@/lib/i18n"
import { NON_LIVE_POLICY_STATUSES, isPolicyCoverageActive } from "@/lib/policy-status"
import { overview } from "@/lib/review/service"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { deepAnalysisAvailableFor } from "@/lib/wallet/analysis-state"
import { policyTitleLines } from "@/lib/wallet/policy-title"
import { buildTodo } from "./build"

/** Everything «Ενέργειες» lists, for the signed-in person (requests come from the session). */
export async function loadTodo(user: { id: string; roles: string }, language: "el" | "en", now = new Date()) {
    const [review, rows, requests, gaps, entitlements] = await Promise.all([
        overview(user.id, now, false, language),
        db.policy.findMany({
            where: { ownerUserId: user.id, status: { not: "deleted" } },
            select: {
                id: true,
                nickname: true,
                insurerName: true,
                policyNumber: true,
                lineOfBusiness: true,
                status: true,
                startDate: true,
                endDate: true,
                acordData: true,
                lastAnalyzedAt: true,
                _count: { select: { documents: true } },
            },
            orderBy: { endDate: "asc" },
        }),
        getPendingActionItems(),
        readLiveGapRows({
            scope: "classified",
            where: { policy: { ownerUserId: user.id, status: { notIn: [...NON_LIVE_POLICY_STATUSES] } }, status: { in: ["open", "detected", "acknowledged"] } },
            select: { policyId: true, definition: { select: { slug: true } } },
        }),
        resolveUserEntitlements(user.id),
    ])
    const t = getTranslations(language)
    const list = buildTodo({
        review,
        policies: rows.map(({ _count, ...policy }) => ({ ...policy, documentCount: _count.documents })),
        names: policyTitleLines(rows, language),
        requests,
        findings: gapsOnActiveCoverage(gaps, rows, now).length,
        language,
        copy: t.todo,
        unreadReasons: t.policyholderExperience.analysisRow,
        deepAnalysisAvailable: deepAnalysisAvailableFor({ tier: entitlements.tier, roles: user.roles }),
        now,
    })
    return { list, policyCount: rows.length, hasActiveCover: rows.some((row) => isPolicyCoverageActive(row, now)) }
}
