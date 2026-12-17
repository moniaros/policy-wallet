"use client"

import { PlanContact } from "@/components/monetization/PlanContact"
import { useState } from 'react'
import { BillingPeriodPicker } from "@/components/monetization/BillingPeriodPicker"
import { Check, X, Star, Shield, Zap } from 'lucide-react'
import { subscriptionCopy } from '@/lib/subscription-copy'
import { usePlanFacts } from '@/components/monetization/PlanFactsProvider'
import { trialDisclosure } from '@/lib/pricing/trial-disclosure'
import { annualSavingsLabel } from '@/lib/pricing/annual-savings'
import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"
import { formatPlanPrice } from '@/lib/pricing/format-plan-price'
import { DEFAULT_ENTITLEMENT_LIMITS } from '@/lib/pricing/plan-defaults'
import { useLanguage } from '@/contexts/LanguageContext'
import { trackJourneyEvent } from '@/lib/journey/funnel'
import { checkoutUnavailableSentence } from '@/lib/pricing/checkout-unavailable-copy'

interface PricingComparisonProps {
    currentPlanId?: string
    /**
     * The door refused with CHECKOUT_UNAVAILABLE although the plan facts said
     * it could take money (no provider, or the deployment changed under an
     * open tab). Treated exactly like `checkout.available === false`.
     */
    checkoutRefused?: boolean
    /** The selected billing period is authoritative — checkout must honour it. */
    onSelectPlan: (planId: string, billingPeriod: 'monthly' | 'annual') => void
    loadingPlanId?: string | null
}

interface PlanTier {
    id: string
    name: Record<string, string>
    description: Record<string, string>
    price: Record<string, string>
    period: Record<string, string>
    badge?: Record<string, string>
    popular?: boolean
    annual?: {
        price: Record<string, string>
        period: Record<string, string>
        savings: Record<string, string> | null
    }
    icon: any
    features: Array<{ name: string; included: boolean }>
}

export function PricingComparison({ currentPlanId, checkoutRefused = false, onSelectPlan, loadingPlanId }: PricingComparisonProps) {
    const { language } = useLanguage()
    const copy = subscriptionCopy
    const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>('monthly')

    // Live admin-managed prices/caps (PlanFactsProvider); the subscription-copy
    // literals below act only as the render fallback inside usePlanFacts.
    const { tierPricing, freePolicyLimit, plusPolicyLimit, checkout } = usePlanFacts()
    const starterFacts = tierPricing('plus')
    const plusFacts = tierPricing('pro')
    const proTrialDays = plusFacts.trialDays
    // The Family ceiling comes from the same entitlement source as the other two (it said ∞).
    const proPolicyLimit = DEFAULT_ENTITLEMENT_LIMITS.pro.policies
    const asCount = (limit: number | null) => (limit == null ? '∞' : String(limit))
    const prices = (value: number) => ({ el: formatPlanPrice(value, 'el'), en: formatPlanPrice(value, 'en') })

    const selectBillingPeriod = (period: 'monthly' | 'annual') => {
        setBillingPeriod(period)
        trackJourneyEvent('billing_period_selected', {
            billing_period: period,
            screen: 'pricing_comparison',
        })
    }

    const selectPlan = (planId: string) => {
        trackJourneyEvent('plan_selected', {
            plan: planId,
            billing_period: billingPeriod,
            screen: 'pricing_comparison',
        })
        onSelectPlan(planId, billingPeriod)
    }

    const tiers: PlanTier[] = [
        {
            id: 'ph-free',
            ...copy.tiers.free,
            price: prices(0),
            icon: Shield,
            features: [
                { name: copy.features.freePolicy[language], included: true },
                { name: copy.features.initialExtraction[language], included: true },
                { name: copy.features.documentStorage[language], included: true },
                { name: copy.features.advancedAI[language], included: false },
                { name: copy.features.reminderEmail30[language], included: true },
            ]
        },
        {
            // Plus (code key `plus`): more policies + the full reminder ladder, NO deep
            // AI (that is Family, code key `pro`).
            id: 'ph-plus',
            ...copy.tiers.plus,
            price: prices(starterFacts.monthlyEur),
            annual: copy.tiers.plus.annual
                ? { ...copy.tiers.plus.annual, price: prices(starterFacts.annualEur), savings: annualSavingsLabel(starterFacts.monthlyEur, starterFacts.annualEur) }
                : undefined,
            icon: Zap,
            features: [
                { name: copy.features.policyLimit[language].replace('{count}', asCount(plusPolicyLimit)), included: true },
                { name: copy.features.documentStorage[language], included: true },
                { name: copy.features.reminderLadder[language], included: true },
                { name: copy.features.basicInsights[language], included: true },
                { name: copy.features.advancedAI[language], included: false },
                { name: copy.features.interactiveQA[language], included: false },
            ]
        },
        {
            id: 'ph-pro',
            ...copy.tiers.pro,
            price: prices(plusFacts.monthlyEur),
            annual: copy.tiers.pro.annual
                ? { ...copy.tiers.pro.annual, price: prices(plusFacts.annualEur), savings: annualSavingsLabel(plusFacts.monthlyEur, plusFacts.annualEur) }
                : undefined,
            icon: Star,
            // The highlighted tier must be the one that actually carries the
            // "Popular"/"Best value" badge — Family (code `pro`), the
            // flagship AI tier every other surface recommends. This flag used to
            // sit on Starter, which has no badge, so the emphasis ribbon rendered
            // the generic word "Upgrade" and the cheaper organizer tier was pushed
            // as the recommendation.
            popular: true,
            features: [
                { name: copy.features.policyLimit[language].replace('{count}', asCount(proPolicyLimit)), included: true },
                { name: copy.features.advancedAI[language], included: true },
                { name: copy.features.interactiveQA[language], included: true },
                { name: copy.features.reminderLadder[language], included: true },
                { name: copy.features.advancedAnalytics[language], included: true },
                { name: copy.features.agentCollaboration[language], included: true },
            ]
        }
    ]

    const comparisonFeatures = [
        { name: copy.features.policyLimitLabel[language], free: asCount(freePolicyLimit), plus: asCount(plusPolicyLimit), pro: asCount(proPolicyLimit) },
        { name: copy.features.advancedAI[language], free: false, plus: false, pro: true },
        { name: copy.features.automaticGapDetection[language], free: false, plus: false, pro: true },
        { name: copy.features.interactiveQA[language], free: false, plus: false, pro: true },
        { name: copy.features.reminderEmail30[language], free: true, plus: true, pro: true },
        { name: copy.features.reminderLadder[language], free: false, plus: true, pro: true },
        { name: copy.features.prioritySupport[language], free: true, plus: true, pro: true },
        { name: copy.features.advancedAnalytics[language], free: false, plus: false, pro: true },
        { name: copy.features.agentCollaboration[language], free: false, plus: false, pro: true },
    ]

    return (
        <div className="w-full max-w-7xl mx-auto px-4">

            {/* Billing toggle — drives the checkout's billingPeriod, not just the price label. */}
            <div className="flex justify-center mb-6">
                <BillingPeriodPicker value={billingPeriod} onChange={selectBillingPeriod} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
                {tiers.map((tier) => {
                    const isCurrent = currentPlanId === tier.id
                    const isPopular = tier.popular
                    // Free is the floor, not a checkout target — offering "Upgrade"
                    // to a paid user routed to a server call that always errored
                    // ("Plan is not purchasable"). Present it as the non-actionable
                    // base plan instead.
                    const isFreeNonCurrent = tier.id === 'ph-free' && !isCurrent
                    const isNeutral = isCurrent || isFreeNonCurrent

                    return (
                        <article key={tier.id}
                            className={`relative rounded-2xl p-5 border group flex flex-col ${isPopular
                                ? 'bg-card border-primary ring-1 ring-primary'
                                : 'bg-muted/40 border-border hover:border-primary/40'
                                }`}
                        >
                            {checkout.available && !checkoutRefused && tier.id === 'ph-pro' && proTrialDays > 0 && (
                                <div className="mb-3 text-sm font-semibold text-primary dark:text-mint">
                                    {copy.trial.badge[language].replace('{days}', String(proTrialDays))}
                                </div>
                            )}

                            {isPopular && (
                                <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground px-4 py-1 rounded-full text-xs font-semibold whitespace-nowrap">
                                    {tier.badge?.[language] ?? copy.cta.upgrade[language]}
                                </div>
                            )}

                            <div className="mb-6">
                                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${isPopular ? 'bg-primary-soft text-primary dark:text-mint' : 'bg-muted text-muted-foreground'
                                    }`}>
                                    <tier.icon className="w-6 h-6" />
                                </div>
                                <h2 className="text-xl font-semibold text-foreground mb-2">
                                    {tier.name[language]}
                                </h2>
                                <p className="text-sm text-muted-foreground min-h-10">
                                    {tier.description[language]}
                                </p>
                            </div>

                            <div className="mb-8">
                                <div className="flex items-baseline gap-1">
                                    <span className="text-3xl font-semibold text-foreground tracking-tighter">
                                        {billingPeriod === 'annual' ? tier.annual?.price[language] : tier.price[language]}
                                    </span>
                                    <span className="text-sm font-bold text-muted-foreground">
                                        {billingPeriod === 'annual' ? tier.annual?.period[language] : tier.period[language]}
                                    </span>
                                </div>
                                {billingPeriod === 'annual' && tier.annual?.savings && (
                                    <span className="text-xs font-bold text-primary dark:text-mint px-2 py-1 bg-primary-soft rounded-full mt-2 inline-block">
                                        {tier.annual.savings[language]}
                                    </span>
                                )}
                            </div>

                            {billingPeriod === 'annual' && tier.annual && (
                                <AnnualCostNotice
                                    monthly={tier.id === 'ph-plus' ? starterFacts.monthlyEur : plusFacts.monthlyEur}
                                    annual={tier.id === 'ph-plus' ? starterFacts.annualEur : plusFacts.annualEur}
                                    language={language}
                                />
                            )}
                            <div className="space-y-3 mb-5 flex-1">
                                {tier.features.map((feature, i) => (
                                    <div key={i} className={`flex items-start gap-3 text-sm ${feature.included
                                        ? 'text-foreground'
                                        : 'text-muted-foreground line-through decoration-muted-foreground/40'
                                        }`}>
                                        <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${feature.included
                                            ? 'bg-primary-soft text-primary dark:text-mint'
                                            : 'bg-muted text-muted-foreground'
                                            }`}>
                                            {feature.included ? <Check role="img" aria-label={copy.features.included[language]} className="w-2.5 h-2.5" /> : <X role="img" aria-label={copy.features.excluded[language]} className="w-2.5 h-2.5" />}
                                        </div>
                                        <span className="font-medium">{feature.name}</span>
                                    </div>
                                ))}
                            </div>

                            {checkout.available && !checkoutRefused && tier.id === 'ph-pro' && (() => {
                                const trial = trialDisclosure(proTrialDays, billingPeriod === 'annual' ? plusFacts.annualEur : plusFacts.monthlyEur, billingPeriod)
                                return trial ? <p className="mb-3 text-center text-xs text-muted-foreground">{trial[language]}</p> : null
                            })()}

                            {/* A paid plan this deployment cannot sell keeps its price
                                and loses its button, exactly like the public pricing card
                                (lib/pricing/stripe-mode.ts; journeys audit A2). */}
                            {!isNeutral && (!checkout.available || checkoutRefused) ? (
                                <p
                                    data-checkout-unavailable={checkout.reason ?? 'refused'}
                                    className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-caption leading-snug text-muted-foreground"
                                >
                                    {checkoutUnavailableSentence(checkout.reason, language)}
                                    <PlanContact language={language} plan={tier.name[language]} billing={billingPeriod} />
                                </p>
                            ) : (
                            <button
                                onClick={() => selectPlan(tier.id)}
                                disabled={isNeutral || !!loadingPlanId}
                                className={`w-full py-4 rounded-xl font-black text-xs uppercase tracking-widest transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isNeutral
                                    ? 'bg-muted text-muted-foreground cursor-default'
                                    : loadingPlanId === tier.id
                                        ? 'bg-primary text-primary-foreground animate-pulse cursor-wait'
                                        : isPopular
                                            ? 'bg-primary text-primary-foreground hover:bg-primary-hover shadow-lg shadow-primary/25 hover:shadow-primary/40 active:scale-95 cursor-pointer'
                                            : 'bg-card border-2 border-border text-foreground hover:border-primary active:scale-95 cursor-pointer'
                                    }`}
                            >
                                {isCurrent
                                    ? copy.cta.currentPlan[language]
                                    : isFreeNonCurrent
                                        ? copy.cta.basePlan[language]
                                        : loadingPlanId === tier.id
                                            ? copy.cta.processing[language]
                                            : (tier.id === 'ph-pro' && proTrialDays > 0
                                                ? copy.trial.cta[language].replace('{days}', String(proTrialDays))
                                                : copy.cta.upgrade[language])}
                            </button>
                            )}
                        </article>
                    )
                })}
            </div>

            {/* In-depth Comparison Table */}
            <div className="mt-12 mb-8 overflow-hidden">
                <div className="text-center mb-6">
                    <h2 className="text-2xl font-semibold text-foreground tracking-tight">
                        {copy.headings.comparison.title[language]}
                    </h2>
                </div>

                <div role="region" aria-label={copy.headings.comparison.title[language]} tabIndex={0} className="overflow-x-auto rounded-2xl border border-border focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                    <table className="w-full text-left border-collapse">
                        <caption className="sr-only">{copy.headings.comparison.title[language]}</caption>
                        <thead>
                            <tr className="bg-muted/50">
                                <th scope="col" className="px-3 py-4 sm:px-5 text-sm font-black text-muted-foreground uppercase tracking-widest">{copy.headings.comparison.featureColumn[language]}</th>
                                <th scope="col" className="px-3 py-4 sm:px-5 text-sm font-black text-foreground uppercase tracking-widest">{copy.tiers.free.name[language]}</th>
                                <th scope="col" className="px-3 py-4 sm:px-5 text-sm font-black text-primary dark:text-mint uppercase tracking-widest">{copy.tiers.plus.name[language]}</th>
                                <th scope="col" className="px-3 py-4 sm:px-5 text-sm font-black text-primary dark:text-mint uppercase tracking-widest">{copy.tiers.pro.name[language]}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {comparisonFeatures.map((feat, i) => (
                                <tr key={i} className="hover:bg-muted/40 transition-colors">
                                    <th scope="row" className="px-3 py-3 sm:px-5 text-sm font-bold text-left text-foreground">{feat.name}</th>
                                    <td className="px-3 py-3 sm:px-5">
                                        {typeof feat.free === 'string' ? (
                                            <span className="text-sm font-bold text-muted-foreground">{feat.free}</span>
                                        ) : feat.free ? (
                                            <Check role="img" aria-label={copy.features.included[language]} className="w-5 h-5 text-primary dark:text-mint" />
                                        ) : (
                                            <X role="img" aria-label={copy.features.excluded[language]} className="w-5 h-5 text-muted-foreground" />
                                        )}
                                    </td>
                                    <td className="px-3 py-3 sm:px-5">
                                        {typeof feat.plus === 'string' ? (
                                            <span className="text-sm font-bold text-primary dark:text-mint">{feat.plus}</span>
                                        ) : feat.plus ? (
                                            <Check role="img" aria-label={copy.features.included[language]} className="w-5 h-5 text-primary dark:text-mint" />
                                        ) : (
                                            <X role="img" aria-label={copy.features.excluded[language]} className="w-5 h-5 text-muted-foreground/40" />
                                        )}
                                    </td>
                                    <td className="px-3 py-3 sm:px-5">
                                        {typeof feat.pro === 'string' ? (
                                            <span className="text-sm font-bold text-primary dark:text-mint">{feat.pro}</span>
                                        ) : feat.pro ? (
                                            <Check role="img" aria-label={copy.features.included[language]} className="w-5 h-5 text-primary dark:text-mint" />
                                        ) : (
                                            <X role="img" aria-label={copy.features.excluded[language]} className="w-5 h-5 text-muted-foreground/40" />
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="mt-16 bg-muted/50 rounded-2xl p-8 md:p-12 text-center relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 blur-[100px] rounded-full -mr-32 -mt-32"></div>
                <h2 className="text-2xl font-black text-foreground mb-8 relative z-10">
                    {copy.headings.faq.title[language]}
                </h2>
                <div className="grid md:grid-cols-2 gap-8 text-left max-w-4xl mx-auto relative z-10">
                    {copy.faq.map((item, i) => (
                        <div key={i}>
                            <h3 className="font-bold text-foreground mb-2">{item.question[language]}</h3>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                                {item.answer[language]
                                    .replace('{starterAnnual}', formatPlanPrice(starterFacts.annualEur, language))
                                    .replace('{plusAnnual}', formatPlanPrice(plusFacts.annualEur, language))}
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        </div >
    )
}
