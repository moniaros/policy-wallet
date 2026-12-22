import { recordSchema } from '@/lib/review/rules'
import { preventionPersonalizationEnabled } from './flag'
import type { BenefitUseView } from './types'
import { db } from '@/lib/db'
import { displayPolicyNumber } from '@/lib/wallet/policy-identity'
import { policyTitleLines } from '@/lib/wallet/policy-title'
import { resolveInsurerDisplay } from '@/lib/wallet/insurer-registry'
import { resolvePreventionPolicy, type PolicyInput } from './benefits'
import { actionsForPolicy } from './catalogue'
import { athensDate } from '@/lib/wellness/nudges'
import { pickCheckupUsage } from '@/lib/wellness/checkup-benefit'
import type { ProgressView } from './types'

export const PREVENTION_POLICY_SELECT = { id: true, createdAt: true, nickname: true, policyNumber: true, insurerName: true, lineOfBusiness: true, status: true, startDate: true, endDate: true, acordData: true,
    documents: { where: { supersededById: null }, select: { id: true, documentHash: true, documentKind: true } } } as const
/** Caller supplies the authenticated subject. No agent/grant expansion, no writes and no models. */
export async function loadPreventionHub(userId: string, now = new Date(), language: 'el' | 'en' = 'el') {
    const year = Number(athensDate(now).slice(0, 4))
    const personalized = preventionPersonalizationEnabled()
    const [rows, state] = await Promise.all([
        db.policy.findMany({ where: { ownerUserId: userId, status: { notIn: ['deleted', 'analyzing'] } }, select: PREVENTION_POLICY_SELECT, orderBy: { createdAt: 'desc' } }),
        preventionState(userId, year),
    ])
    return buildHub(rows, state, now, language, year, personalized)
}

export function preventionState(userId: string, year: number) {
    return Promise.all([
        db.preventionProgress.findMany({ where: { userId, policy: { ownerUserId: userId, status: { not: 'deleted' } } } }),
        db.healthBenefitUsage.findMany({ where: { userId, benefit: 'annual_checkup', year: { in: [year - 1, year] } } }),
        db.preventionCheckIn.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { answers: true, createdAt: true } }),
        db.reviewEntry.findMany({ where: { userId, kind: 'renewal' }, select: { policyId: true, details: true } }),
        db.preventionBenefitUse.findMany({ where: { userId, policy: { ownerUserId: userId, status: { not: 'deleted' } } } }),
    ])
}

function renewalDecided(details: unknown, expires?: string | null) {
    const result = recordSchema.safeParse(details)
    return result.success && result.data.kind === 'renewal' && result.data.end === expires && result.data.outcome !== 'considering'
}

export async function renewalAlreadyDecided(userId: string, policyId: string, expires?: string | null) {
    const rows = await db.reviewEntry.findMany({ where: { userId, policyId, kind: 'renewal' }, select: { details: true } })
    return rows.some(row => renewalDecided(row.details, expires))
}

type Row = PolicyInput & { createdAt?: Date }

// One current upload per insurer and policy number. A new copy must not
// inherit the previous document's consent, history or notification schedule.
export function currentUploads(rows: Row[], now: Date) {
    const current = new Map<string, { index: number; rank: string }>()
    const resolved = rows.map(row => resolvePreventionPolicy(row, now))
    const hidden = new Set<number>()
    for (const [index, row] of rows.entries()) {
        const policy = resolved[index]
        if (policy.historical || policy.upcoming || !row.insurerName) continue
        const number = displayPolicyNumber(row.policyNumber)?.toLowerCase()
        const insurer = resolveInsurerDisplay(row.insurerName).displayName.toLowerCase()
        if (!number || !insurer) continue
        const key = JSON.stringify([insurer, number])
        const rank = [policy.expires ?? '0000', row.createdAt?.toISOString(), row.id].join('|')
        const previous = current.get(key)
        if (previous && previous.rank >= rank) hidden.add(index)
        else {
            if (previous) hidden.add(previous.index)
            current.set(key, { index, rank })
        }
    }
    return resolved.filter((_, index) => !hidden.has(index))
}

export async function currentUpload(userId: string, row: Row, now = new Date()) {
    const number = displayPolicyNumber(row.policyNumber)?.toLowerCase()
    if (!number || !row.insurerName) return resolvePreventionPolicy(row, now)
    const others = await db.policy.findMany({
        where: { ownerUserId: userId, id: { not: row.id }, status: { notIn: ['deleted', 'analyzing'] } },
        select: { id: true, policyNumber: true },
    })
    const ids = others.filter(p => displayPolicyNumber(p.policyNumber)?.toLowerCase() === number).map(p => p.id)
    if (!ids.length) return resolvePreventionPolicy(row, now)
    const candidates = await db.policy.findMany({
        where: { ownerUserId: userId, id: { in: ids }, status: { notIn: ['deleted', 'analyzing'] } },
        select: PREVENTION_POLICY_SELECT,
    })
    return currentUploads([row, ...candidates], now).find(p => p.id === row.id)
}

export function buildHub(rows: Parameters<typeof resolvePreventionPolicy>[0][], state: Awaited<ReturnType<typeof preventionState>>, now: Date, language: 'el' | 'en' = 'el', year = Number(athensDate(now).slice(0, 4)), personalized = preventionPersonalizationEnabled()) {
    const [progress, legacy, checkin, decisions, benefitUses] = state
    // Named by the thing each one protects: a plan that says «Interamerican (0042-…)» three
    // times does not tell its reader which reminder is about the car.
    const names = policyTitleLines(rows, language)
    const policies = currentUploads(rows, now).map(policy => ({ ...policy, label: names.get(policy.id) ?? policy.label }))
    const progressViews: ProgressView[] = progress.map(p => ({ itemKey: p.itemKey, status: p.status, remindAt: p.remindedAt ? null : p.remindAt?.toISOString().slice(0, 10) ?? null, sourceVersion: p.sourceVersion, barrier: p.barrier, helpful: p.helpful, periodKey: p.periodKey, knowsProcedure: p.knowsProcedure, plannedFor: p.plannedFor?.toISOString().slice(0, 10) ?? null }))
    for (const policy of policies) for (const item of policy.items) {
        if (!item.legacyCheckup) continue
        const old = pickCheckupUsage(legacy, policy.id, year)
        const completed = old?.status === 'completed' && legacy.find(row => row.policyKey === policy.id && row.year === year)?.completedAt
        if (old) progressViews.push({ itemKey: item.id, completedOn: completed ? athensDate(completed) : null, status: old.status === 'completed' ? 'done' : old.intent === 'not_relevant' ? 'dismissed' : old.intent === 'later' ? 'later' : old.intent === 'considering' ? 'planned' : 'clear', remindAt: old.remindAt?.toISOString().slice(0, 10) ?? null, sourceVersion: null, barrier: null, helpful: null })
    }
    const uses: BenefitUseView[] = benefitUses.map(u => ({ itemKey: u.itemKey, periodKey: u.periodKey, sourceVersion: u.sourceVersion, status: u.status, usedOn: u.usedOn?.toISOString().slice(0,10) ?? null }))
    return { today: athensDate(now), personalized, uses, legacyUsageUnknown: personalized && legacy.length > 0, policies, actions: policies.flatMap(policy => actionsForPolicy(policy).filter(item =>
            item.origin !== 'renewal' || !decisions.some(row => row.policyId === policy.id && renewalDecided(row.details, policy.expires)))), progress: progressViews,
        checkin: checkin ? { answers: checkin.answers as Record<string, unknown>, createdAt: checkin.createdAt.toISOString() } : null }
}
