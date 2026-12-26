import { renewalChoices } from "@/lib/decisions/choices"
import { db } from "@/lib/db"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { loadPreventionHub } from "@/lib/prevention/service"
import { preventionPlan } from "@/lib/prevention/plan"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import { complianceObligations } from "@/lib/insurance/policy-conditions"
import { policyTitle, policyTitleLines } from "@/lib/wallet/policy-title"
import { termPremium } from "@/lib/wallet/policy-facts"
import { premiumCurrencyOf, selectPremiumBearingPolicies } from "@/lib/wallet/premium-footprint"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { athensDate } from "@/lib/wellness/nudges"
import { access, recordSchema } from "./rules"

export const selectEntry = {
    id: true,
    kind: true,
    key: true,
    policyId: true,
    recipientId: true,
    details: true,
    createdAt: true,
    updatedAt: true,
} as const
export async function entries(userId: string) {
    const rows = await db.reviewEntry.findMany({
        where: {
            userId,
            OR: [{ policyId: null }, { policy: { ownerUserId: userId, status: { not: "deleted" } } }],
        },
        select: selectEntry,
        orderBy: { updatedAt: "desc" },
    })
    return rows.flatMap((row) => {
        const parsed = recordSchema.safeParse(row.details)
        return parsed.success && parsed.data.kind === row.kind
            ? [
                  {
                      ...row,
                      hasFile: !!row.details && typeof row.details === "object" && "file" in row.details,
                      details: parsed.data,
                  },
              ]
            : []
    })
}
export async function rights(userId: string) {
    const permissions = access(await resolveUserEntitlements(userId))
    return { ...permissions, monitor: permissions.monitor && preventionHubEnabled() }
}
export async function overview(userId: string, now = new Date(), loadHistory = true, language: "el" | "en" = "el") {
    const today = athensDate(now)
    const [hub, rows, records, permission, choices] = await Promise.all([
        preventionHubEnabled() ? loadPreventionHub(userId, now, language) : null,
        db.policy.findMany({
            where: { ownerUserId: userId, status: { notIn: ["deleted", "analyzing"] } },
            select: {
                id: true,
                ownerUserId: true,
                createdByUserId: true,
                insurerName: true,
                nickname: true,
                policyNumber: true,
                lineOfBusiness: true,
                privateToOwner: true,
                acordData: true,
                status: true,
                startDate: true,
                endDate: true,
                premiumAmount: true,
                premiumCurrency: true,
                documents: {
                    where: {
                        supersededById: null,
                        OR: [{ validationStatus: "validated" }, { validationStatus: null }],
                    },
                    select: {
                        id: true,
                        documentKind: true,
                        uploadedAt: true,
                        effectiveFrom: true,
                        effectiveTo: true,
                        extractionCache: loadHistory,
                    },
                },
                _count: {
                    select: {
                        gapInstances: {
                            where: { status: { in: ["open", "detected", "acknowledged"] }, supersededAt: null },
                        },
                    },
                },
            },
        }),
        entries(userId),
        rights(userId),
        renewalChoices(userId),
    ])
    const names = policyTitleLines(rows, language)
    const active = selectPremiumBearingPolicies(rows, now)
        .policies.map((p) => ({
            ...p,
            ...agendaFacts(p, now, names.get(p.id) ?? "", !!hub),
            detail: policyTitle(p, language).detail,
            currency: premiumCurrencyOf(p),
            premium: termPremium(p),
        }))
        .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
    const { plan, benefits } = ownerPlan(hub, today)
    return { userId, today, active, permission, plan, benefits, records, choices, uses: hub?.uses ?? [] }
}
export type Overview = Awaited<ReturnType<typeof overview>>
export function currentUse(v: Overview, item: string) {
    return v.benefits.find((b) => b.item.id === item && b.status === "used" && !b.stale)
}
export function allowance(row: Overview["benefits"][number], units: number) {
    const limit = row.item.rules?.usesPerPeriod
    if (
        !row.item.period ||
        !limit ||
        row.item.state !== "documented" ||
        row.item.activationUnconfirmed ||
        row.stale ||
        row.status === "unknown" ||
        row.item.rules?.exclusiveWith?.length
    )
        return null
    return Math.max(0, limit - (row.status === "used" ? Math.max(1, units) : 0))
}

export function agendaFacts(
    p: Parameters<typeof resolvePolicyLifecycle>[0] & { acordData: unknown },
    now: Date,
    /** From policyTitleLines over the whole wallet, so no two rows read the same. */
    label: string,
    managedConditions = false,
) {
    const lifecycle = resolvePolicyLifecycle(p, now)
    const conditions = (p.acordData as { conditions?: unknown } | null)?.conditions
    const duties = complianceObligations(
        !managedConditions && Array.isArray(conditions) ? conditions.filter((c) => c && typeof c.text === "string") : [],
    )
    return {
        label,
        days: lifecycle.daysUntilExpiry,
        end: lifecycle.endDate ? athensDate(lifecycle.endDate) : null,
        duties: duties.map((d) => ({ ...d, dueBy: undefined })),
    }
}
export function ownerPlan(hub: Awaited<ReturnType<typeof loadPreventionHub>> | null, today: string) {
    return hub
        ? preventionPlan(
              [...hub.policies.flatMap((p) => p.items), ...hub.actions],
              hub.policies,
              hub.progress,
              hub.uses,
              today,
          )
        : { plan: [], benefits: [] }
}
