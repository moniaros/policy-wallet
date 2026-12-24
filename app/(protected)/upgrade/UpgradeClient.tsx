"use client"

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'
import { PricingComparison } from '@/components/account/PricingComparison'
import { getSubscriptionCopy } from '@/lib/subscription-copy'
import { upgradeSubscription } from '../account/actions'
import { sanitizeReturnPath } from '@/lib/navigation/return-to'
import { trackJourneyEvent } from '@/lib/journey/funnel'
import { isCheckoutUnavailable } from '@/lib/pricing/checkout-unavailable-copy'

const UPGRADE_COPY = {
    redirecting: { el: 'Μετάβαση σε ασφαλή πληρωμή...', en: 'Redirecting to secure payment...' },
    genericError: { el: 'Κάτι πήγε στραβά. Δοκιμάστε ξανά.', en: 'Something went wrong. Please try again.' },
} as const

const pick = (pair: { el: string; en: string }, language: string) =>
    language === 'el' ? pair.el : pair.en

export function UpgradeClient({ currentPlanId, atCapacity, initialBilling, notice }: {
    currentPlanId: string
    atCapacity?: number
    initialBilling?: 'monthly' | 'annual'
    /** About the plan the person already has: a failed payment, or what a switch does to it. */
    notice?: ReactNode
}) {
    const searchParams = useSearchParams()
    const { t, language } = useLanguage()
    const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null)
    // The door said this deployment takes no payments: the cards then show the
    // pricing card's sentence instead of their buttons (journeys audit A2). The
    // usual path never gets here — PricingComparison reads the same answer from
    // the plan facts before it renders a button.
    const [checkoutRefused, setCheckoutRefused] = useState(false)

    // Context preservation: the trigger that sent the user here passes
    // ?return=<path>; after Stripe, /upgrade/success deep-links back to it.
    const returnTo = searchParams.get('return') || undefined
    const triggerReason = searchParams.get('reason') || 'direct'

    useEffect(() => {
        trackJourneyEvent('pricing_viewed', {
            screen: 'protected_upgrade_page',
            trigger_source: triggerReason,
        })
    }, [triggerReason])

    const handleSubscribe = async (planId: string, billingPeriod: 'monthly' | 'annual') => {
        if (planId === currentPlanId) return

        setLoadingPlanId(planId)
        try {
            const result = await upgradeSubscription(planId, billingPeriod, returnTo)

            if (isCheckoutUnavailable(result)) {
                setCheckoutRefused(true)
                setLoadingPlanId(null)
                return
            }

            if (result.error) {
                toast.error(result.error)
                setLoadingPlanId(null)
                return
            }

            if (result.url) {
                trackJourneyEvent('upgrade_started', {
                    source: `protected_upgrade_page:${triggerReason}:${billingPeriod}`,
                    tier: planId,
                })
                toast.success(pick(UPGRADE_COPY.redirecting, language))
                // Keep the button in its processing state through the redirect —
                // the old `finally` cleared it synchronously, so the CTA looked
                // idle/clickable again during the 800ms toast wait + navigation.
                setTimeout(() => {
                    window.location.href = result.url!
                }, 800)
                return
            }

            // Neither url nor error — unexpected; release the button.
            setLoadingPlanId(null)
        } catch (error) {
            toast.error(pick(UPGRADE_COPY.genericError, language))
            setLoadingPlanId(null)
        }
    }

    const headingTitle = getSubscriptionCopy('headings.pricing.title', language)
    const headingSubtitle = getSubscriptionCopy('headings.pricing.subtitle', language)
    return (
        <div className="pw-page-shell py-6 lg:py-8">
            {/* Back to the screen that raised the question, or to the plan page. */}
            <div className="mx-auto max-w-7xl px-4">
                <Link href={sanitizeReturnPath(returnTo) ?? '/account/plan'} className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {t.common.back}
                </Link>
            </div>
            <header className="mx-auto mb-6 max-w-2xl px-4 text-center">
                <h1 className="pw-holder-title">{headingTitle}</h1>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{headingSubtitle}</p>
            </header>
            {notice && <div className="mx-auto mb-6 max-w-2xl px-4">{notice}</div>}

            <div className="relative z-10">
                {/* Pricing Comparison */}
                <PricingComparison
                    currentPlanId={currentPlanId}
                    initialBilling={initialBilling}
                    fullWalletSize={triggerReason === "policy_limit" || triggerReason === "policy_upload_limit" ? atCapacity : undefined}
                    checkoutRefused={checkoutRefused}
                    onSelectPlan={handleSubscribe}
                    loadingPlanId={loadingPlanId}
                />
            </div>

        </div>
    )
}
