export const runtime = "nodejs"

import { notFound } from "next/navigation"
import { reminderReturn } from "@/lib/prevention/reminder-return"
import { ReminderFocus } from "./ReminderFocus"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { resolvePolicyLifecycle, NON_LIVE_POLICY_STATUSES } from "@/lib/policy-status"
import { branchFamilyId } from "@/lib/insurance/taxonomy"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { policyTitleLines } from "@/lib/wallet/policy-title"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { ENDED_RELATIONSHIP_STATUSES, resolvePolicyAdvisors } from "@/lib/agent-visibility"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { pickCheckupUsage, reminderWindow, resolveCheckupBenefit } from "@/lib/wellness/checkup-benefit"
import { loadCatalogueInsurers, matchVerifiedCallCentre } from "@/lib/wallet/verified-insurer-contact"
import { athensDate, nudgeForDate } from "@/lib/wellness/nudges"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import { householdPlan } from "./household"
import { loadPreventionHub } from "@/lib/prevention/service"
import { PreventionHubClient } from "./PreventionHubClient"
import { WellnessClient, type BenefitView } from "./WellnessClient"

/**
 * The wellness page (spec v2 §9, prevention brief 2026-09-24). Reads only
 * the person's own rows. Policy facts are what each health policy's reading
 * STATES, worded by how sure the evidence is (lib/wellness/checkup-benefit.ts).
 * No screening schedule is derived from age, sex or answers.
 */
export default async function WellnessPage({ searchParams }: { searchParams: Promise<{ reminder?: string | string[] }> }) {
    const { dbUser } = await getAuthenticatedUser()
    const now = new Date()
    const lang = resolveUserLanguage(dbUser.preferredLanguage)
    const { reminder } = await searchParams
    const destination = reminder === undefined ? null : await reminderReturn(dbUser.id, reminder, now)
    if (reminder !== undefined && !destination) notFound()
    if (preventionHubEnabled()) {
        const [hub, shares, settings] = await Promise.all([
            loadPreventionHub(dbUser.id, now, lang),
            db.healthShare.findMany({ where: { userId: dbUser.id, status: "active" }, select: { id: true } }),
            db.userNotificationSettings.findUnique({ where: { userId: dbUser.id }, select: { dailyNudgeOptIn: true } }).catch(() => undefined),
        ])
        const household = await householdPlan(dbUser.id, hub.policies)
        const target = destination?.kind === "annual"
            ? hub.policies.find(p => p.id === destination.policyId)?.items.find(item => item.legacyCheckup)?.id
            : destination?.itemId
        if (destination && !target) notFound()
        return <>{target && <ReminderFocus target={target} />}<PreventionHubClient {...hub} household={household} shares={shares} nudgePushOn={settings === undefined ? null : settings?.dailyNudgeOptIn ?? false} window={reminderWindow(now)} /></>
    }
    const year = Number(athensDate(now).slice(0, 4))

    const [policies, policyCount, usages, assessments, settings, relationships, shares, entitlements] = await Promise.all([
        db.policy.findMany({
            where: { ownerUserId: dbUser.id, status: { notIn: [...NON_LIVE_POLICY_STATUSES] } },
            select: { id: true, ownerUserId: true, createdByUserId: true, insurerName: true, policyNumber: true, nickname: true, lineOfBusiness: true, status: true, startDate: true, endDate: true, acordData: true },
        }),
        db.policy.count({ where: { ownerUserId: dbUser.id, status: { notIn: [...NON_LIVE_POLICY_STATUSES] } } }),
        db.healthBenefitUsage.findMany({ where: { userId: dbUser.id, year: { in: [year - 1, year] }, benefit: "annual_checkup" }, select: { policyKey: true, year: true, status: true, intent: true, remindAt: true, remindedAt: true } }),
        db.healthRiskAssessment.findMany({ where: { userId: dbUser.id }, select: { id: true } }),
        db.userNotificationSettings.findUnique({ where: { userId: dbUser.id }, select: { dailyNudgeOptIn: true } }).catch(() => null),
        db.customerRelationship.findMany({
            where: { policyholderUserId: dbUser.id, status: { notIn: [...ENDED_RELATIONSHIP_STATUSES] } },
            orderBy: { createdAt: "asc" },
            select: { id: true, agentUserId: true, agent: { select: { name: true } } },
        }),
        db.healthShare.findMany({ where: { userId: dbUser.id, status: "active" }, select: { id: true, agentUserId: true, createdAt: true, lastViewedAt: true } }).catch(() => []),
        resolveUserEntitlements(dbUser.id),
    ])

    const health = policies.filter((p) => resolvePolicyLifecycle(p, now).status !== "upcoming" && (p.acordData as any)?.health?.annualCheckupIncluded !== undefined)
    const names = policyTitleLines(health, lang)
    const catalogue = health.length ? await loadCatalogueInsurers() : []
    const benefits: BenefitView[] = await Promise.all(
        health.map(async (p) => {
            const u = pickCheckupUsage(usages, p.id, year)
            const benefit = resolveCheckupBenefit(p, u, now)
            const value = (p.acordData as any)?.health?.annualCheckupIncluded
            return {
                policyId: p.id,
                label: names.get(p.id)!,
                benefit,
                value: typeof value === "boolean" ? value : null,
                // Fallback only: the document's own coordination-centre number wins.
                insurerCallCentre: benefit.contactPhone ? null : matchVerifiedCallCentre(catalogue, p.insurerName),
                usage: { status: u?.status ?? "available", intent: u?.intent ?? null, remindAt: u?.remindAt ? u.remindAt.toISOString().slice(0, 10) : null },
                // An advisor only when one can already see THIS policy, and the plan allows messaging.
                advisorAvailable: entitlements.limits.agentCollaboration === true && (await resolvePolicyAdvisors(p)).length > 0,
            }
        })
    )

    if (destination && (destination.kind !== "annual" || !benefits.some(b => b.policyId === destination.policyId))) notFound()
    const latest = assessments[0]
    return (
        <>{destination?.kind === "annual" && <ReminderFocus target={`checkup-${destination.policyId}`} />}
        <WellnessClient
            year={year}
            day={athensDate(now)}
            nudgeId={nudgeForDate(now)}
            nudgePushOn={settings?.dailyNudgeOptIn ?? false}
            hasPolicies={policyCount > 0}
            benefits={benefits}
            window={reminderWindow(now)}
            latestAssessment={null}
            assessmentCount={assessments.length}
            advisors={relationships.map((r) => ({ relationshipId: r.id, agentUserId: r.agentUserId, name: displayPersonName(r.agent.name) }))}
            shares={shares.map((s) => ({ id: s.id, agentUserId: s.agentUserId, createdAt: s.createdAt.toISOString(), lastViewedAt: s.lastViewedAt?.toISOString() ?? null }))}
        /></>
    )
}
