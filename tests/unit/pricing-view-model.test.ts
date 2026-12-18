import { afterEach, describe, it, expect, vi } from 'vitest'

vi.mock('next/cache', () => ({
    unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}))
vi.mock('@/lib/db', () => ({ db: {} }))

import { buildSyntheticCatalog, type CatalogPlan } from '@/lib/pricing/plan-catalog'
import { buildPublicPricingContent, formatEur } from '@/lib/pricing/pricing-view-model'
import { publicPricingContent } from '@/lib/pricing/public-pricing-content'

/**
 * These cases are about PRICE and COPY, so they state a deployment that can
 * charge. The refusal-to-sell rule has its own file
 * (`pricing-refuses-unchargeable-plans.test.ts`); leaving it to ambient env
 * here would make every copy assertion depend on whether STRIPE_SECRET_KEY
 * happened to be set in the runner.
 */
const CAN_CHARGE = { available: true, reason: null } as const

function synthetic(): CatalogPlan[] {
    return structuredClone(buildSyntheticCatalog())
}

describe('formatEur', () => {
    it('renders integers bare and decimals with two places', () => {
        expect(formatEur(29)).toBe('€29')
        expect(formatEur(7.99)).toBe('€7.99')
        expect(formatEur(0)).toBe('€0')
    })
})

describe('buildPublicPricingContent', () => {
    afterEach(() => { vi.unstubAllEnvs() })

    it.each([undefined, '0'])('only omits the monitoring row when the prevention hub is unavailable (%s)', (flag) => {
        vi.stubEnv('PREVENTION_HUB_ENABLED', flag)
        const built = buildPublicPricingContent(synthetic(), CAN_CHARGE)
        const rows = publicPricingContent.policyholder.comparisonRows
        expect(rows.filter(row => row.claim === 'reviewMonitoring')).toHaveLength(1)
        expect(built.policyholder.comparisonRows).toEqual(rows.filter(row => row.claim !== 'reviewMonitoring'))
        expect(built.agent.comparisonRows).toEqual(publicPricingContent.agent.comparisonRows)
    })

    it('with monitoring enabled the default catalog reproduces the template EXACTLY (zero copy drift)', () => {
        vi.stubEnv('PREVENTION_HUB_ENABLED', '1')
        const built = buildPublicPricingContent(synthetic(), CAN_CHARGE)
        // `trialDays` is the one field the view model ADDS: the plan row's trial length (PW-C02-D10),
        // set only where the row has a trial. Everything else is the template, untouched.
        const withoutTrial = JSON.parse(JSON.stringify(built), (k, v) => (k === 'trialDays' ? undefined : v))
        expect(withoutTrial).toEqual(publicPricingContent)
        const trialByPlan = Object.fromEntries(
            built.policyholder.plans.map((p) => [p.checkoutPlanId ?? p.key, p.trialDays]),
        )
        expect(trialByPlan['ph-pro']).toBe(14)
        expect(trialByPlan['ph-plus']).toBeUndefined()
        expect(trialByPlan['free']).toBeUndefined()
    })

    it('an admin price edit reaches the card amounts', () => {
        const catalog = synthetic().map((p) =>
            p.id === 'ph-pro' ? { ...p, monthlyEur: 8.99, effectiveAnnualEur: 89 } : p
        )
        const built = buildPublicPricingContent(catalog, CAN_CHARGE)
        const pro = built.policyholder.plans.find((p) => p.checkoutPlanId === 'ph-pro')!
        expect(pro.pricing.monthly.value).toBe(8.99)
        expect(pro.pricing.annual?.value).toBe(89)
    })

    it('a changed price replaces the hand-written savings prose with computed savings', () => {
        const catalog = synthetic().map((p) =>
            p.id === 'ph-pro' ? { ...p, monthlyEur: 8.99, effectiveAnnualEur: 89 } : p
        )
        const built = buildPublicPricingContent(catalog, CAN_CHARGE)
        const pro = built.policyholder.plans.find((p) => p.checkoutPlanId === 'ph-pro')!
        // 8.99×12 − 89 = 18.88 → ~€19
        expect(pro.pricing.annual?.savings?.en).toBe('Save about €19 a year')
        expect(pro.pricing.annual?.savings?.el).toMatch(/περίπου 19\s€ τον χρόνο/)
    })

    it('an annual price that is no cheaper states NO saving, never the template default (review pass 11, C1)', () => {
        const catalog = synthetic().map((p) =>
            p.id === 'ph-pro' ? { ...p, effectiveAnnualEur: 110 } : p.id === 'ph-plus' ? { ...p, effectiveAnnualEur: 59.88 } : p
        )
        const built = buildPublicPricingContent(catalog, CAN_CHARGE)
        for (const id of ['ph-pro', 'ph-plus']) {
            const plan = built.policyholder.plans.find((p) => p.checkoutPlanId === id)!
            expect(plan.pricing.annual?.savings, id).toBeNull()
        }
    })

    it('unchanged prices keep the template savings prose verbatim', () => {
        const built = buildPublicPricingContent(synthetic(), CAN_CHARGE)
        const pro = built.policyholder.plans.find((p) => p.checkoutPlanId === 'ph-pro')!
        expect(pro.pricing.annual?.savings).toEqual(
            publicPricingContent.policyholder.plans.find((p) => p.checkoutPlanId === 'ph-pro')!
                .pricing.annual?.savings
        )
    })

    it('isPublic=false drops the plan card', () => {
        const catalog = synthetic().map((p) =>
            p.id === 'ph-plus' ? { ...p, isPublic: false } : p
        )
        const built = buildPublicPricingContent(catalog, CAN_CHARGE)
        expect(built.policyholder.plans.map((p) => p.key)).toEqual(['free', 'pro'])
        // other audience untouched
        expect(built.agent.plans).toHaveLength(publicPricingContent.agent.plans.length)
    })

    it('keeps retired and missing rows out of both cards and comparison cells', () => {
        const catalog = synthetic().filter(p => p.id !== 'agent-agency')
        catalog.find(p => p.id === 'agent-free')!.isActive = false
        const { agent } = buildPublicPricingContent(catalog, CAN_CHARGE)
        expect(agent.plans.map(p => p.key)).toEqual(['agent-starter', 'agent-pro'])
        for (const row of agent.comparisonRows) expect(Object.keys(row.values)).toEqual(['agent-starter', 'agent-pro'])
    })

    it('reflects admin names, ordering, trials and limits without sharing internal fields', () => {
        const catalog = synthetic()
        const pro = catalog.find(p => p.id === 'agent-pro')!
        Object.assign(pro, { sortOrder: 0, displayName: 'Broker Team', trialDays: 9, effectiveAnnualEur: 715 })
        Object.assign(pro.entitlements, { aiAnalysesPerMonth: 82, maxCustomers: null, commissionTracking: false })
        const { agent } = buildPublicPricingContent(catalog, CAN_CHARGE)
        expect(agent.plans[1]).toMatchObject({
            name: { el: 'Broker Team', en: 'Broker Team' }, trialDays: 9, checkoutPlanId: 'agent-pro',
        })
        expect(agent.plans[1].pricing.annual?.value).toBe(715)
        const features = agent.plans[1].features
        expect(features.find(f => f.claim === 'agent.analysesPerMonth')?.label.en).toBe('82 analyses a month')
        expect(features.find(f => f.claim === 'agent.commissionTracking')?.included).toBe(false)
        expect(agent.comparisonRows.find(r => r.claim === 'agent.clients')?.values['agent-pro']).toMatchObject({ en: 'Unlimited' })
        expect(agent.comparisonRows.find(r => r.claim === 'agent.analysesPerMonth')?.values['agent-pro']).toBe('82')
        expect(JSON.stringify(agent)).not.toContain('monthlyTokenBudget')
    })

    it('updates both languages and the FAQ without mutating the shared template', () => {
        const catalog = synthetic()
        const free = catalog.find(p => p.id === 'ph-free')!
        Object.assign(free.entitlements, { policies: 7 })
        const { policyholder } = buildPublicPricingContent(catalog, CAN_CHARGE)
        expect(policyholder.plans[0].features[0].label.en).toBe('Up to 7 policies')
        expect(policyholder.comparisonRows[0].values.free).toBe('7')
        expect(policyholder.faqItems[0].answer.el).toContain('7')
        expect(publicPricingContent.policyholder.comparisonRows[0].values.free).toBe('1')
        free.isPublic = false
        expect(buildPublicPricingContent(catalog, CAN_CHARGE).policyholder.faqItems[0].answer.en).not.toContain('free plan')
    })
})
