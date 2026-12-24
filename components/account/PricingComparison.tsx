"use client"

import { PlanFinder } from "@/components/pricing/PlanFinder"
import { PlanOpening } from "@/components/monetization/PlanOpening"
import { useState } from 'react'
import { BillingPeriodPicker } from "@/components/monetization/BillingPeriodPicker"
import { Check, X, Star, Shield, Zap } from 'lucide-react'
import { subscriptionCopy } from '@/lib/subscription-copy'
import { usePlanFacts } from '@/components/monetization/PlanFactsProvider'
import { trialDisclosure } from '@/lib/pricing/trial-disclosure'
import { annualSavingsLabel } from '@/lib/pricing/annual-savings'
import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"
import { formatPlanPrice } from '@/lib/pricing/format-plan-price'
import { FeatureComparison } from '@/components/pricing/FeatureComparison'
import { publicPricingContent, walletFeatures, OVERLAP_SCOPE } from '@/lib/pricing/public-pricing-content'
import { useLanguage } from '@/contexts/LanguageContext'
import { trackJourneyEvent } from '@/lib/journey/funnel'
import { checkoutUnavailableSentence } from '@/lib/pricing/checkout-unavailable-copy'

interface PricingComparisonProps {
    currentPlanId?: string
    fullWalletSize?: number
    /**
     * The door refused with CHECKOUT_UNAVAILABLE although the plan facts said
     * it could take money (no provider, or the deployment changed under an
     * open tab). Treated exactly like `checkout.available === false`.
     */
    checkoutRefused?: boolean
    initialBilling?: 'monthly' | 'annual'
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
}

export function PricingComparison({ currentPlanId, fullWalletSize, initialBilling = 'monthly', checkoutRefused = false, onSelectPlan, loadingPlanId }: PricingComparisonProps) {
    const { language } = useLanguage()
    const copy = subscriptionCopy
    const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>(initialBilling)

    // Live admin-managed prices/caps (PlanFactsProvider); the subscription-copy
    // literals below act only as the render fallback inside usePlanFacts.
    const { tierPricing, facts, checkout } = usePlanFacts()
    const starterFacts = tierPricing('plus')
    const plusFacts = tierPricing('pro')
    const proTrialDays = plusFacts.trialDays
    const { plans, comparisonRows } = facts?.policyholder ?? publicPricingContent.policyholder
    const canBuy = checkout.available && !checkoutRefused
    const availableFaq = copy.faq.filter(item =>
        (item.kind !== "payment" || canBuy) &&
        (item.kind !== "annual" || ["ph-plus", "ph-pro"].every(id => plans.some(p => p.checkoutPlanId === id)))
    )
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
            annual: { price: prices(0), period: copy.tiers.plus.annual.period, savings: null },
            icon: Shield,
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
        },
        {
            id: 'ph-pro',
            ...copy.tiers.pro,
            price: prices(plusFacts.monthlyEur),
            annual: copy.tiers.pro.annual
                ? { ...copy.tiers.pro.annual, price: prices(plusFacts.annualEur), savings: annualSavingsLabel(plusFacts.monthlyEur, plusFacts.annualEur) }
                : undefined,
            icon: Star,
            // The generic product comparison features Family. A capacity
            // question uses the lowest price that actually adds room below.
            popular: true,
        }
    ]

    const priceFor = (id: string) => {
        const price = id === "ph-plus" ? starterFacts : plusFacts
        return billingPeriod === "annual" ? price.annualEur : price.monthlyEur
    }
    const capacityPlans = fullWalletSize === undefined ? [] : plans.filter(plan =>
        ((plan.checkoutPlanId === "ph-plus" && currentPlanId === "ph-free") ||
         (plan.checkoutPlanId === "ph-pro" && currentPlanId !== "ph-pro")) &&
        (plan.policyLimit === null || (plan.policyLimit ?? 0) > fullWalletSize)
    )
    const match = capacityPlans.sort((a, b) => priceFor(a.checkoutPlanId!) - priceFor(b.checkoutPlanId!))[0]
    const comparisonPlans = fullWalletSize === undefined ? plans : plans.map(plan => ({
        ...plan, isHighlighted: plan === match, badge: undefined,
    }))

    return (
        <div className="w-full max-w-7xl mx-auto px-4">

            {/* Billing toggle — drives the checkout's billingPeriod, not just the price label. */}
            <div className="flex justify-center mb-6">
                <BillingPeriodPicker value={billingPeriod} onChange={selectBillingPeriod} />
            </div>

            {fullWalletSize === undefined && (
                <PlanFinder workspace audience="policyholder" plans={plans} language={language}
                    period={billingPeriod} onPeriod={selectBillingPeriod} />
            )}
            {fullWalletSize !== undefined && (
                <div className="mx-auto mb-8 max-w-xl rounded-2xl bg-primary-soft p-4 text-sm text-foreground dark:bg-primary/10" role="status">
                    {match?.checkoutPlanId ? <>
                        <p>{copy.capacity.cheapest[language]}</p>
                        <a href={`#plan-${match.checkoutPlanId}`} className="inline-block min-h-11 py-3 font-semibold text-primary underline underline-offset-4 dark:text-mint">
                            {match.name[language]} · {formatPlanPrice(priceFor(match.checkoutPlanId), language)}
                            {match.pricing[billingPeriod]?.period[language]}
                            {" · "}{match.features.find(f => f.claim === "policies")?.label[language]}
                        </a>
                        {!canBuy && <p>{checkoutUnavailableSentence(checkout.reason, language)}</p>}
                    </> : <p>{copy.capacity.none[language]}</p>}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
                {plans.map((plan) => {
                    const tier = tiers.find(t => t.id === (plan.checkoutPlanId ?? 'ph-free'))
                    if (!tier) return null
                    const isCurrent = currentPlanId === tier.id
                    const isPopular = fullWalletSize === undefined ? tier.popular : plan === match
                    // Free is the floor, not a checkout target — offering "Upgrade"
                    // to a paid user routed to a server call that always errored
                    // ("Plan is not purchasable"). Present it as the non-actionable
                    // base plan instead.
                    const isFreeNonCurrent = tier.id === 'ph-free' && !isCurrent
                    const isNeutral = isCurrent || isFreeNonCurrent
                    const isDowngrade = tier.id === 'ph-plus' && currentPlanId === 'ph-pro'
                    // A trial is an offer to someone who does not have the plan yet.
                    const offersTrial = canBuy && !isCurrent && tier.id === 'ph-pro' && proTrialDays > 0

                    return (
                        <article key={tier.id} id={`plan-${tier.id}`}
                            className={`relative scroll-mt-24 rounded-2xl p-5 border group flex flex-col ${isFreeNonCurrent || (isCurrent && tier.id === 'ph-free') ? 'max-md:order-last' : isPopular ? 'max-md:order-first' : ''} ${isPopular
                                ? 'bg-card border-primary ring-1 ring-primary'
                                : 'bg-muted/40 border-border hover:border-primary/40'
                                }`}
                        >
                            {offersTrial && (
                                <div className="mb-3 text-sm font-semibold text-primary dark:text-mint">
                                    {copy.trial.badge[language].replace('{days}', String(proTrialDays))}
                                </div>
                            )}

                            {isPopular && (
                                <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground px-4 py-1 rounded-full text-xs font-semibold whitespace-nowrap">
                                    {plan === match ? copy.capacity.label[language] : tier.badge?.[language] ?? copy.cta.upgrade[language]}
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
                                    {plan.description[language]}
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

                            {billingPeriod === 'annual' && tier.id !== 'ph-free' && tier.annual && (
                                <AnnualCostNotice
                                    monthly={tier.id === 'ph-plus' ? starterFacts.monthlyEur : plusFacts.monthlyEur}
                                    annual={tier.id === 'ph-plus' ? starterFacts.annualEur : plusFacts.annualEur}
                                    language={language}
                                />
                            )}
                            <div className="space-y-3 mb-5 flex-1">
                                {walletFeatures(plan).map((feature, i) => (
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
                                        <span className="font-medium">
                                            {feature.label[language]}
                                            {feature.claim === "duplicateDetection" && (
                                                <span className="mt-1 block text-xs font-normal">{OVERLAP_SCOPE[language]}</span>
                                            )}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            {canBuy && isDowngrade && (
                                <p className="mb-3 text-center text-xs text-muted-foreground">
                                    {copy.cta.switchNote[language].replace('{plan}', copy.tiers.pro.name[language])}
                                </p>
                            )}
                            {offersTrial && (() => {
                                const trial = trialDisclosure(proTrialDays, billingPeriod === 'annual' ? plusFacts.annualEur : plusFacts.monthlyEur, billingPeriod)
                                return trial ? <p className="mb-3 text-center text-xs text-muted-foreground">{trial[language]}</p> : null
                            })()}

                            {/* A paid plan this deployment cannot sell keeps its price
                                and loses its button, exactly like the public pricing card
                                (lib/pricing/stripe-mode.ts; journeys audit A2). */}
                            {!isNeutral && (!checkout.available || checkoutRefused) ? (
                                <div
                                    data-checkout-unavailable={checkout.reason ?? 'refused'}
                                    className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-caption leading-snug text-muted-foreground"
                                >
                                    {checkoutUnavailableSentence(checkout.reason, language)}
                                    <PlanOpening language={language} plan={tier.name[language]} planId={tier.id} billing={billingPeriod} />
                                </div>
                            ) : (
                            <button
                                onClick={() => selectPlan(tier.id)}
                                disabled={isNeutral || !!loadingPlanId}
                                className={`w-full py-4 rounded-xl font-semibold text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isNeutral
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
                                                : isDowngrade
                                                    ? copy.cta.switchTo[language].replace('{plan}', tier.name[language])
                                                    : copy.cta.upgradeTo[language].replace('{plan}', tier.name[language]))}
                            </button>
                            )}
                        </article>
                    )
                })}
            </div>

            {/* In-depth Comparison Table */}
            <div className="mt-12 mb-8 sm:overflow-hidden">
                <div className="text-center mb-6">
                    <h2 className="text-2xl font-semibold text-foreground tracking-tight">
                        {copy.headings.comparison.title[language]}
                    </h2>
                </div>

                <FeatureComparison plans={comparisonPlans} rows={comparisonRows} language={language} className="rounded-2xl border border-border max-sm:[--table-top:4rem]" />
            </div>

            <div className="mt-16 bg-muted/50 rounded-2xl p-8 md:p-12 text-center relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 blur-[100px] rounded-full -mr-32 -mt-32"></div>
                <h2 className="text-2xl font-black text-foreground mb-8 relative z-10">
                    {copy.headings.faq.title[language]}
                </h2>
                <div className="grid md:grid-cols-2 gap-8 text-left max-w-4xl mx-auto relative z-10">
                    {availableFaq.map((item, i) => (
                        <div key={i}>
                            <h3 className="font-bold text-foreground mb-2">{item.question[language]}</h3>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                                {item.kind === 'upgrade' && !canBuy
                                    ? checkoutUnavailableSentence(checkout.reason, language)
                                    : item.answer[language]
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
