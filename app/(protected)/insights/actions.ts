"use server"

import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from '@/lib/agent-consent'
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"
import { currencyOf, premiumTotals, type PremiumTotals } from "@/lib/agent/premium-totals"
import { startOfAthensMonth } from "@/lib/policy-status"

import { liveAgentRelationshipsWhere } from "@/lib/agent-visibility"

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { getAgentPolicyVisibilityWhere } from "@/lib/agent-visibility"
import { resolvePolicyLifecycle, calendarDaysUntil } from "@/lib/policy-status"
import { hasRecordedPremium, isPremiumBearing } from "@/lib/wallet/premium-footprint"
import { isAgentRole } from "@/lib/auth/require-agent"
import { OPEN_GAP_STATUSES } from "@/lib/wallet/gap-status"
import {
    conversionRate as conversionRateOf,
    renewalRate as renewalRateOf,
} from "@/lib/agent/pipeline-metrics"
import { readLiveGapRows } from "@/lib/gaps/gap-rows"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { resolveGapContent } from "@/lib/wallet/gap-report"

export interface InsightsData {
    portfolioHealth: {
        totalCustomers: number
        activeCustomers: number
        invitedCustomers: number
        notInvitedCustomers: number
        inactiveCustomers: number
        activationRate: number
    }
    policyBreakdown: {
        lineOfBusiness: string
        count: number
        totalPremium: PremiumTotals
    }[]
    renewalTimeline: {
        policyId: string
        policyNumber: string
        insurerName: string
        customerName: string
        customerId: string
        lineOfBusiness: string
        endDate: string
        daysUntilExpiry: number
        premiumCurrency: string | null
        premiumAmount: number | null
    }[]
    opportunityMetrics: {
        total: number
        open: number
        contacted: number
        quoted: number
        won: number
        lost: number
        conversionRate: number
        totalPotentialValue: number
        totalWonValue: number
    }
    /** Manager deal-review (MEDIC §K Next): book-level qualification health. */
    qualification: import('@/lib/medic/portfolio').QualificationHealth
    premiumSummary: {
        totalPremium: PremiumTotals
        avgPremiumPerCustomer: PremiumTotals
        avgPoliciesPerCustomer: number
    }
    recentGaps: {
        id: string
        /** The definition's slug — what the provenance class and its citation are looked up by (F5). */
        slug: string | null
        title: string
        severity: string
        customerName: string
        policyNumber: string
        detectedAt: string
    }[]
    renewalMetrics: {
        totalTracked: number
        pendingRenewals: number
        overdueRenewals: number
        renewedThisMonth: number
        lapsedThisMonth: number
        renewalRate: number
        premiumAtRisk: PremiumTotals
    }
}

export async function getInsightsData(): Promise<InsightsData | null> {
    const authResult = await getAuthenticatedUserOrNull()
    if (!authResult) return null
    if (!isAgentRole(authResult.dbUser.roles)) return null

    const agentId = authResult.dbUser.id

    // 1. Customer stats
    const relationships = await db.customerRelationship.findMany({
        where: liveAgentRelationshipsWhere(agentId),
        include: {
            customer: {
                select: { id: true, name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL }
            }
        }
    })

    const activeCustomers = relationships.filter(r => r.status === 'active').length
    // Added is not invited: the row starts pending before any invitation goes out.
    const invitedCustomers = relationships.filter(r => r.status === 'pending_activation' && r.activationStatus === 'invited').length
    const notInvitedCustomers = relationships.filter(r => r.status === 'pending_activation' && r.activationStatus !== 'invited').length
    const inactiveCustomers = relationships.filter(r => r.status !== 'active' && r.status !== 'pending_activation').length
    const totalCustomers = relationships.length
    const activationRate = totalCustomers > 0 ? Math.round((activeCustomers / totalCustomers) * 100) : 0

    // 2. Policy breakdown
    const customerIds = relationships.map(r => r.policyholderUserId)
    // Book insights cover the agent's OWN book — policies they uploaded or
    // were granted. A relationship alone never exposes a customer's portfolio.
    const allPolicies = await db.policy.findMany({
        where: {
            ownerUserId: { in: customerIds },
            ...(await getAgentPolicyVisibilityWhere(agentId)),
        },
        select: {
            id: true,
            policyNumber: true,
            insurerName: true,
            lineOfBusiness: true,
            premiumAmount: true, premiumCurrency: true,
            endDate: true,
            ownerUserId: true,
            status: true,
            // Needed by resolvePolicyLifecycle: the real end date lives in the
            // extracted envelope, not the (placeholder-prone) endDate column.
            acordData: true,
        }
    })

    // Premium figures may only count policies actually in force — the stored
    // status is never updated to 'expired', so it cannot be trusted as a filter.
    const policies = allPolicies.filter((p) => isPremiumBearing(p))

    // Group by line of business
    const lobMap = new Map<string, typeof policies>()
    for (const p of policies) {
        const lob = p.lineOfBusiness || 'other'
        const existing = lobMap.get(lob) || []
        existing.push(p)
        lobMap.set(lob, existing)
    }

    const policyBreakdown = Array.from(lobMap.entries())
        .map(([lineOfBusiness, data]) => ({
            lineOfBusiness,
            count: data.length,
            totalPremium: premiumTotals(data),
        }))
        .sort((a, b) => b.count - a.count)

    // 3. Renewal timeline (next 90 days)
    const now = new Date()

    // The one identity rule: this read the name column raw, so a client who had
    // not accepted was named here and nowhere else, and one without a name was «Unknown».
    const policyCounts = new Map<string, number>()
    for (const p of allPolicies) policyCounts.set(p.ownerUserId, (policyCounts.get(p.ownerUserId) ?? 0) + 1)
    const customerMap = new Map(relationships.map(r => [
        r.policyholderUserId,
        presentCustomerIdentity(r, r.customer, policyCounts.get(r.policyholderUserId) ?? 0).name,
    ]))

    // Athens calendar days, like every other expiry count in the product.
    //
    // The window was `endDate >= now`, and endDate is stored at midnight, so a
    // policy expiring TODAY left this list the moment the clock passed 00:00
    // UTC — 03:00 in Athens. The agent lost it from their renewal pipeline on
    // the one day the renewal could still be saved, and it never reappeared: the
    // next day it is simply expired. The day count was separately hand-rolled
    // from UTC milliseconds, so it could also disagree by one with the wallet
    // and the renewals page for the same policy.
    const renewalTimeline = policies
        .map(p => ({ p, endDate: resolvePolicyLifecycle(p, now).endDate }))
        .filter((entry): entry is { p: typeof entry.p; endDate: Date } => entry.endDate !== null)
        .map(({ p, endDate }) => ({
            policyId: p.id,
            policyNumber: p.policyNumber || 'N/A',
            insurerName: p.insurerName || 'Unknown',
            customerName: customerMap.get(p.ownerUserId) ?? '',
            customerId: p.ownerUserId,
            lineOfBusiness: p.lineOfBusiness || 'other',
            endDate: endDate.toISOString(),
            daysUntilExpiry: calendarDaysUntil(endDate, now),
            premiumCurrency: currencyOf(p),
            premiumAmount: hasRecordedPremium(p) ? Number(p.premiumAmount) : null,
        }))
        .filter(item => item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= 90)
        .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry)

    // 4. Opportunity metrics — grouped counts + summed estimate in the DB
    // instead of loading every opportunity row and running five filter passes.
    const oppGroups = await db.opportunity.groupBy({
        by: ['status'],
        where: { relationship: liveAgentRelationshipsWhere(agentId) },
        _count: { _all: true },
        _sum: { estimatedPremium: true },
    })
    const countByStatus = (s: string) => oppGroups.find(g => g.status === s)?._count._all ?? 0
    const oppTotal = oppGroups.reduce((n, g) => n + g._count._all, 0)
    const oppOpen = countByStatus('open')
    const oppContacted = countByStatus('contacted')
    const oppQuoted = countByStatus('quoted')
    const oppWon = countByStatus('won')
    const oppLost = countByStatus('lost')
    // DECIDED denominator (won + lost) — see lib/agent/pipeline-metrics.
    // Against the full total an advisor with 5 won, 5 lost and 40 open read
    // 11% instead of 50%, and the rate fell every time they prospected.
    const conversionRate = conversionRateOf(oppWon, oppLost)

    const totalPotentialValue = oppGroups
        .filter(g => g.status !== 'won' && g.status !== 'lost')
        .reduce((sum, g) => sum + Number(g._sum.estimatedPremium ?? 0), 0)

    // Won value needs a per-row (wonPremium ?? estimatedPremium) coalesce that
    // groupBy can't express — fetch just the won rows (a small subset).
    const wonOpps = await db.opportunity.findMany({
        where: { relationship: liveAgentRelationshipsWhere(agentId), status: 'won' },
        select: { wonPremium: true, estimatedPremium: true },
    })
    const totalWonValue = wonOpps
        .reduce((sum, o) => sum + Number(o.wonPremium ?? o.estimatedPremium ?? 0), 0)

    // 4b. Manager deal-review (MEDIC): qualification health over the OPEN
    // pipeline — same pure computation as the dashboard tile, book-level here.
    const { computeQualificationHealth } = await import('@/lib/medic/portfolio')
    const openPipelineRows = await db.opportunity.findMany({
        where: {
            relationship: liveAgentRelationshipsWhere(agentId),
            status: { in: ['open', 'contacted', 'quoted'] },
        },
        select: { status: true, estimatedPremium: true, medicScore: true, medic: true },
    })
    const qualification = computeQualificationHealth(
        openPipelineRows.map((o) => ({
            status: o.status,
            estimatedPremium: o.estimatedPremium ? Number(o.estimatedPremium) : null,
            medicScore: o.medicScore ?? null,
            medic: o.medic,
        }))
    )

    // 5. Premium summary
    const totalPremium = premiumTotals(policies)
    const avgPremiumPerCustomer = totalCustomers > 0 ? totalPremium.map(t => ({ ...t, amount: t.amount / totalCustomers })) : []
    const avgPoliciesPerCustomer = totalCustomers > 0 ? policies.length / totalCustomers : 0

    // 6. Recent gaps across customers — only on policies the agent may see
    // (their own uploads or owner-granted). Exposing gap titles + policy
    // numbers of un-granted policies is the leak #95 closed everywhere else.
    const recentGaps = await readLiveGapRows({ scope: "disclosed",
        where: {
            policy: { ownerUserId: { in: customerIds }, ...(await getAgentPolicyVisibilityWhere(agentId)) },
            status: { in: [...OPEN_GAP_STATUSES] }
        },
        include: {
            definition: { select: { title: true, slug: true } },
            policy: {
                select: {
                    policyNumber: true,
                    ownerUserId: true,
                    lineOfBusiness: true,
                }
            }
        },
        orderBy: { detectedAt: 'desc' },
        take: 10,
    })

    // The title comes from the shared resolver, like every other surface that names
    // a finding. A catalogue row's own `title` has one language, so an advisor
    // reading in English met a Greek heading.
    const language = resolveUserLanguage(authResult.dbUser.preferredLanguage)
    const gapTitle = (gap: (typeof recentGaps)[number]): string => {
        const content = resolveGapContent(gap.definition?.slug ?? "", { lineOfBusiness: gap.policy?.lineOfBusiness })
        return language === "el" ? content.titleEl : content.titleEn
    }

    // 7. Renewal metrics
    const monthStart = startOfAthensMonth(now)

    const policy = await visibleRenewalPolicies(authResult.dbUser)
    const [totalTracked, pendingRenewals, overdueRenewals, renewedThisMonth, lapsedThisMonth, atRiskRenewals] = await Promise.all([
        db.policyRenewal.count({ where: { policy, agentUserId: agentId } }),
        db.policyRenewal.count({ where: { policy, agentUserId: agentId, status: "pending" } }),
        db.policyRenewal.count({ where: { policy, agentUserId: agentId, status: "overdue" } }),
        db.policyRenewal.count({
            where: { policy, agentUserId: agentId, status: "completed", outcomeAt: { gte: monthStart } },
        }),
        db.policyRenewal.count({
            where: { policy, agentUserId: agentId, outcome: "lapsed", outcomeAt: { gte: monthStart } },
        }),
        db.policyRenewal.findMany({
            where: { policy, agentUserId: agentId, status: { in: ["pending", "overdue"] } },
            include: { policy: { select: { premiumAmount: true, premiumCurrency: true } } },
        }),
    ])

    const premiumAtRisk = premiumTotals(atRiskRenewals.map(r => r.policy))
    const renewalRate = renewalRateOf(renewedThisMonth, lapsedThisMonth)

    return {
        portfolioHealth: {
            totalCustomers,
            activeCustomers,
            invitedCustomers,
            notInvitedCustomers,
            inactiveCustomers,
            activationRate,
        },
        policyBreakdown,
        renewalTimeline,
        opportunityMetrics: {
            total: oppTotal,
            open: oppOpen,
            contacted: oppContacted,
            quoted: oppQuoted,
            won: oppWon,
            lost: oppLost,
            conversionRate,
            totalPotentialValue: Math.round(totalPotentialValue),
            totalWonValue: Math.round(totalWonValue),
        },
        qualification,
        premiumSummary: {
            totalPremium,
            avgPremiumPerCustomer,
            avgPoliciesPerCustomer,
        },
        recentGaps: recentGaps.map(g => ({
            slug: g.definition?.slug ?? null,
            id: g.id,
            title: gapTitle(g),
            severity: g.severity,
            customerName: g.policy ? customerMap.get(g.policy.ownerUserId) ?? '' : '',
            policyNumber: g.policy?.policyNumber || 'N/A',
            detectedAt: g.detectedAt.toISOString(),
        })),
        renewalMetrics: {
            totalTracked,
            pendingRenewals,
            overdueRenewals,
            renewedThisMonth,
            lapsedThisMonth,
            renewalRate,
            premiumAtRisk,
        },
    }
}
