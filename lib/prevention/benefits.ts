import { excludesAnnualCheckup } from './checkup-evidence'
import { BenefitCompositionSchema, BenefitRulesSchema } from './contracts'
import { preventionPersonalizationEnabled } from './flag'
import { parseDocumentDate } from "@/lib/dates/document-date"
import { athensDate } from '@/lib/wellness/nudges'
import { createHash } from 'node:crypto'
import { containsUnreadableMarker } from '@/lib/wallet/unreadable-value'
import { AREA_IDS, areaForLob, type AttentionAreaId } from '@/lib/protection/domains'
import { branchFamilyId, normalizeBranch } from '@/lib/insurance/taxonomy'
import { resolvePolicyLifecycle } from '@/lib/policy-status'
import { policyLabel } from '@/lib/wallet/policy-identity'
import type { ExtractionSource } from '@/lib/services/ai/extraction-citations'
import type { Localized, PreventionItem, PreventionPolicy } from './types'

const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 24)
const text = (v: unknown): string => typeof v === 'string' && !containsUnreadableMarker(v) ? v.trim().slice(0, 1500) : ''
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const localized = (v: any): Localized => ({ el: text(v?.el), en: text(v?.en) })
const TERM_KEYS = ['beneficiaries', 'frequency', 'cost', 'limit', 'network', 'waitingPeriod', 'conditions', 'procedure', 'provider', 'tests'] as const
function isAnnualCheckup(perk: { name?: Localized; rules?: { code?: string } } | null) {
    if (perk?.rules?.code && perk.rules.code !== 'other') return perk.rules.code === 'annual_checkup'
    const name = localized(perk?.name)
    return [name.el, name.en].some(value =>
        /^(?:(?:annual |yearly )?(?:health |medical )?check ?up|(?:ετησιοσ )?(?:προληπτικοσ ελεγχοσ|τσεκ απ))(?: υγειασ)?$/.test(fold(value).replace(/ς/g, 'σ')))
}

/** An explicit discount beats a model's free-service tag; unlocated free claims stay unresolved. */
function benefitCost(perk: any, source?: ExtractionSource): PreventionItem['costType'] {
    const wording = fold([text(perk?.terms?.cost), text(perk?.description?.el), text(perk?.description?.en), source?.snippet || ''].join(' '))
    if (perk?.perkType === 'discount' || /εκπτωσ|discount|προνομιακ|preferential/.test(wording)) return 'discount'
    if (isAnnualCheckup(perk) && perk?.perkType === 'free_service') return checkupCost(source)
    const costSource = fold(source?.snippet || '')
    if (/\b(?:not free|no free|extra fee|paid upgrade)\b|δεν ειναι δωρεαν|με επιπλεον χρεωση/.test(costSource)) return 'not_stated'
    if (perk?.perkType === 'free_service' && source?.verified && /δωρεαν|χωρις (κοστος|χρεωση)|free|no (charge|cost)/.test(costSource)) return 'free_service'
    return 'not_stated'
}

// A check-up flag says nothing about price. Accept only an explicit, located
// statement about this service, never a generic "free" elsewhere on the page.
function checkupCost(source?: ExtractionSource): PreventionItem['costType'] {
    if (!source?.verified || !source.snippet || /[?;;]/.test(source.snippet)) return 'not_stated'
    const clause = fold(source.snippet).replace(/ς/g, "σ")
    if (/^(?:(?:one|a|an|1) )?free (?:annual |yearly )?(?:health |medical )?check ?up(?: (?:is )?(?:included|provided))?$/.test(clause) ||
        /^(?:παρεχεται |περιλαμβανεται )?(?:ενα |1 )?δωρεαν (?:ετησιοσ |ετησιο )?(?:προληπτικοσ ελεγχοσ|check ?up|τσεκ απ)$/.test(clause)) return 'free_service'
    return 'not_stated'
}

export interface PolicyInput {
    id: string; nickname?: string | null; policyNumber?: string | null; insurerName?: string | null
    lineOfBusiness: string; status: string; startDate?: Date | string | null; endDate?: Date | string | null; acordData: unknown
    documents?: Array<{ id: string; documentHash: string | null; documentKind: string | null }>
}
/** Evidence belongs to the extraction envelope, never the newest document/run by coincidence. */
function evidence(acord: any) {
    return {
        documentId: text(acord?.extraction?.documentId) || null,
        runId: text(acord?.extraction?.analysisRunId) || null,
        extractedAt: text(acord?.extraction?.extractedAt) || null,
    }
}
function safeSource(v: any): ExtractionSource | undefined {
    if (!v || typeof v !== 'object') return undefined
    return { snippet: text(v.snippet) || undefined, page: Number.isInteger(v.page) && v.page > 0 ? v.page : undefined,
        verified: typeof v.verified === 'boolean' ? v.verified : undefined,
        verifiedPage: Number.isInteger(v.verifiedPage) ? v.verifiedPage : undefined }
}
/** Semantic placement is independent of the policy branch. Unknown placement stays with its policy area. */
export function benefitDomains(perk: any, fallback: AttentionAreaId): AttentionAreaId[] {
    const content = fold([perk?.name?.el, perk?.name?.en, perk?.description?.el, perk?.description?.en].filter(Boolean).join(' '))
    const found: AttentionAreaId[] = []
    if (/blood|check up|checkup|medical|health|dental|optical|οπτικ|vision care|οδοντ|οφθαλμ|αιματολογ|εξετασ|υγει|ιατρ/.test(content)) found.push('health')
    if (/leak|home|smoke|διαρρο|κατοικ|πυραν/.test(content)) found.push('residence')
    if (/roadside|vehicle|οδικ|οχημα/.test(content)) found.push('mobility')
    if (/cyber|digital|ψηφιακ|κυβερνο/.test(content)) found.push('lifestyle')
    const suggested = Array.isArray(perk?.preventionDomains) ? perk.preventionDomains.filter((d: any) => AREA_IDS.includes(d)) : []
    // Model tags can suggest placement, never eligibility, cost or an action.
    return [...new Set<AttentionAreaId>(found.length ? found : suggested.length ? suggested : [fallback])]
}
// A located quotation only supports the words it contains. In particular,
// a recurring clause is never a basis for calculating a future due date.
function policyRequirements(policy: PolicyInput, area: AttentionAreaId, today: string, expires: string | null) {
    const data = policy.acordData as any
    if (!Array.isArray(data?.conditions)) return []
    const provenance = evidence(data)
    const result = new Map<string, PreventionItem>()
    for (const [index, condition] of data.conditions.slice(0, 100).entries()) {
        const clause = text(condition?.text)
        if (!fold(clause)) continue
        const citation = safeSource(data.extraction?.sources?.['acordData.conditions.' + index])
        const exact = !!provenance.documentId && citation?.verified && citation.snippet &&
            citation.snippet.replace(/\s+/g, ' ') === clause.replace(/\s+/g, ' ')
        const date = text(condition.dueBy)
        const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
            new Date(date).toISOString().slice(0, 10) === date
        const [year, month, day] = date.split('-')
        const printed = clause.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/g) ?? []
        const dueOn = exact && valid && printed.length === 1 &&
            (printed[0] === date || printed[0] === [day, month, year].join('/')) ? date : undefined
        if (dueOn && (dueOn < today || (expires && dueOn > expires))) continue
        const id = 'action:' + policy.id + ':condition-' + digest(fold(clause))
        if (result.get(id)?.state === 'documented') continue
        result.set(id, {
            id, policyId: policy.id, kind: 'preparation', origin: 'condition',
            title: { el: clause, en: clause },
            description: {
                el: 'Ελέγξτε με τον ασφαλιστή αν ο όρος ισχύει για εσάς και τι αποδεικτικό χρειάζεται. Η ολοκλήρωση είναι προσωπική σημείωση.',
                en: 'Ask your insurer whether this term applies and what proof to keep. Marking it done only updates your personal record.',
            },
            dueOn, domains: [area], state: exact ? 'documented' : 'clarify',
            sourceVersion: digest([provenance, clause, dueOn, citation, policy.endDate]),
            healthRelated: area === 'health' || benefitDomains({ name: { en: clause } }, area).includes('health'),
            terms: [], source: exact ? citation : undefined, ...provenance,
        })
    }
    return [...result.values()]
}

export function resolvePreventionPolicy(policy: PolicyInput, now = new Date()): PreventionPolicy {
    const acord = policy.acordData as any
    const area = areaForLob(normalizeBranch(policy.lineOfBusiness).id)?.id ?? 'lifestyle'
    const provenance = evidence(acord)
    const sources = acord?.extraction?.sources ?? {}
    const parsedComposition = preventionPersonalizationEnabled() ? BenefitCompositionSchema.safeParse(acord?.extraction?.benefitComposition) : null
    const composition = parsedComposition?.success ? parsedComposition.data : null
    // This view describes the documented benefit period, never whether renewal was paid.
    // Keep the shared Athens lifecycle resolver; do not mutate the policy/gap timeline.
    const lifecycle = resolvePolicyLifecycle(composition?.period ? { ...policy, endDate: composition.period.end, acordData: undefined } : policy, now)
    if (lifecycle.status === 'upcoming' || (composition?.period && composition.period.start > athensDate(now))) {
        return { id: policy.id, label: policy.nickname || policyLabel(policy), historical: false, upcoming: true, domains: [area], items: [] }
    }
    const historical = lifecycle.status === 'expired' || lifecycle.status === 'cancelled'
    // Document membership is checked on every read, including actions and reminder jobs.
    // A removed, replaced or newly attached source requires explicit reanalysis, never a page-load model call.
    const live = policy.documents?.filter(d => !d.documentKind || ['policy_schedule', 'renewal_notice', 'certificate', 'terms_and_conditions'].includes(d.documentKind))
    const sourceChanged = !!composition && !!live && (live.length !== composition.documents.length || composition.documents.some(d => !live.some(l => l.id === d.id && l.documentHash === d.hash)))
    if (sourceChanged || (!composition && provenance.documentId && policy.documents && !policy.documents.some(d => d.id === provenance.documentId))) return { id: policy.id, label: policy.nickname || policyLabel(policy), historical, domains: [area], items: [], expires: lifecycle.endDate ? athensDate(lifecycle.endDate) : null, sourceChanged: true }
    const rawPerks = composition ? composition.benefits.map(b => b.perk) : acord?.perksAndBenefits
    const identityReview = composition && composition.documents.length > 1 &&
        composition.issues.some(issue => issue === 'identity_conflict' || issue === 'identity_unconfirmed')
    const perks = Array.isArray(rawPerks) ? rawPerks.slice(0, 100) : []
    const items: PreventionItem[] = []
    const annualSource = safeSource(sources['acordData.health.annualCheckupIncluded'])
    const annualExcluded = !composition && (acord?.health?.annualCheckupIncluded === false ||
        excludesAnnualCheckup(annualSource?.snippet) || perks.some((perk, index) =>
            isAnnualCheckup(perk) && excludesAnnualCheckup(sources['acordData.perksAndBenefits.' + index]?.snippet)))
    for (const [index, perk] of perks.entries()) {
        const title = localized(perk?.name)
        if (!title.el && !title.en) continue
        const composite = composition?.benefits[index]
        const ref = composite?.sources.benefit
        // Composition sorts and merges entries. A matching array index in the
        // primary extraction is not evidence for a composed benefit.
        const primary = composite ? {} : sources
        const source = ref ? safeSource({ page: ref.page, snippet: ref.snippet, verified: ref.located }) : safeSource(primary[`acordData.perksAndBenefits.${index}`])
        if (isAnnualCheckup(perk) && (annualExcluded || excludesAnnualCheckup(source?.snippet))) continue
        const terms = TERM_KEYS.flatMap(key => {
            const value = text(perk?.terms?.[key])
            const ref = composite?.sources[`terms.${key}`]
            return value ? [{ key, value, source: ref ? safeSource({ page: ref.page, snippet: ref.snippet, verified: ref.located }) : safeSource(primary[`acordData.perksAndBenefits.${index}.terms.${key}`]), evidence: ref }] : []
        })
        if (text(perk?.usageLimit) && !terms.some(t => t.key === 'frequency')) terms.push({ key: 'frequency', value: text(perk.usageLimit), source: undefined, evidence: undefined })
        const domains = benefitDomains(perk, area)
        const identity = [fold(title.el || title.en), fold(text(perk?.terms?.beneficiaries)), fold(text(perk?.terms?.provider))]
        const id = `benefit:${policy.id}:${composite?.key ?? digest(identity)}`
        const parsedRules = BenefitRulesSchema.safeParse(perk.rules)
        const rules = parsedRules.success ? parsedRules.data : undefined
        const year = athensDate(now).slice(0, 4)
        const period = composition && rules?.frequencyBasis === 'insurance_year' ? composition.period : composition && rules?.frequencyBasis === 'calendar_year' ? { key: `calendar:${year}`, start: `${year}-01-01`, end: `${Number(year)+1}-01-01` } : null
        const item: PreventionItem = {
            id, policyId: policy.id, kind: 'benefit', title, description: localized(perk.description), domains,
            state: historical ? 'historical' : identityReview && composite?.state === 'documented' ? 'clarify' :
                composite ? composite.state : source?.verified === true && source.snippet ? 'documented' : 'clarify',
            sourceVersion: composition ? digest([composition.sourceVersion, composite?.key, period?.key]) : digest([provenance, perk, source]),
            ...(composition ? { rules, period, periods: rules?.frequencyBasis === 'insurance_year' ? composite?.periods : period ? [period] : [], issues: composition.issues, activationUnconfirmed: true, conditions: composition.conditions, conflicts: composite?.conflicts } : {}), healthRelated: domains.includes('health'),
            costType: benefitCost(perk, source),
            terms, source, ...provenance,
            ...(composition ? { documentId: ref?.documentId ?? null, runId: ref?.runId ?? null, extractedAt: composition.generatedAt } : {}),
            contactPhone: text(perk.contactPhone) || undefined,
            contactUrl: /^https:\/\//.test(text(perk.contactUrl)) ? text(perk.contactUrl) : undefined,
        }
        // Repeated extraction entries do not create repeated rights. Conflicting entries stay review-only.
        const prior = items.find(i => i.id === id)
        if (prior) { if (prior.sourceVersion !== item.sourceVersion) { prior.state = historical ? 'historical' : 'clarify'; prior.terms = []; prior.costType = 'not_stated'; prior.contactPhone = undefined; prior.contactUrl = undefined } }
        else items.push(item)
    }
    // Compatibility bridge: the old check-up remains the SAME progress/reminder record, on any branch.
    if (!composition && !annualExcluded && acord?.health?.annualCheckupIncluded === true) {
        const source = annualSource
        const checkup = acord.health.checkup ?? {}
        const terms = ['frequency','limitAmount','tests','network','waitingPeriodDays','conditions'].flatMap(key => {
            const raw = checkup[key]
            const value = Array.isArray(raw) ? raw.join(', ') : typeof raw === 'number' ? String(raw) : text(raw)
            return value ? [{ key, value, source: safeSource(sources[`acordData.health.checkup.${key}`]) }] : []
        })
        const duplicate = items.find(i => isAnnualCheckup({ name: i.title }))
        if (duplicate) { duplicate.legacyCheckup = true; duplicate.healthRelated = true }
        else items.push({ id: `checkup:${policy.id}`, policyId: policy.id, kind: 'benefit', legacyCheckup: true,
            title: { el: 'Παροχή check-up', en: 'Check-up benefit' }, description: { el: 'Δείτε τι αναφέρει το ασφαλιστήριο και πώς ζητείται η παροχή.', en: 'Review what the policy states and how to request the benefit.' },
            domains: ['health'], state: historical ? 'historical' : source?.verified && source.snippet ? 'documented' : 'clarify',
            sourceVersion: digest([provenance, checkup, source]), healthRelated: true, costType: checkupCost(source), terms, source, ...provenance })
    }
    // A personal log is useful even without structured benefit rules. Bound it to
    // this calendar year and the policy dates, never infer an insurer allowance.
    const start = parseDocumentDate(policy.startDate)
    if (!composition && !historical && start && lifecycle.endDate) {
        const year = Number(athensDate(now).slice(0, 4))
        const first = athensDate(start)
        const last = athensDate(lifecycle.endDate)
        const until = new Date(Date.parse(last) + 86400000).toISOString().slice(0, 10)
        const from = first > `${year}-01-01` ? first : `${year}-01-01`
        const end = until < `${year+1}-01-01` ? until : `${year+1}-01-01`
        for (const item of items) {
            if (!item.legacyCheckup && from < end) item.logPeriod = { key: `log:${year}:${first}:${last}`, start: from, end }
        }
    }
    const expires = lifecycle.endDate ? athensDate(lifecycle.endDate) : null
    return { id: policy.id, branch: branchFamilyId(policy.lineOfBusiness), label: policy.nickname || policyLabel(policy), historical, items, requirements: historical ? [] : policyRequirements(policy, area, athensDate(now), expires), expires,
        domains: [...new Set<AttentionAreaId>([area, ...items.flatMap(i => i.domains)])] }
}
