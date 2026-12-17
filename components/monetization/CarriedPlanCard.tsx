"use client"

/**
 * Post-onboarding continuity card: the plan the user picked at signup was
 * carried through onboarding but never activated. This surfaces it once on
 * the home page and takes them straight to checkout for THAT plan — no
 * re-selection. Dismissal is remembered locally so it never nags.
 *
 * What the plan adds is read from the plan's OWN claims on the pricing page
 * (`publicPricingContent`, each line tied to an enforced entitlement and
 * parity-tested in plan-gating-parity.test.ts) — never one sentence for both
 * plans. That sentence promised «πλήρη ανάλυση AI» for Plus, which has none
 * (journeys audit 2026-11-25, A3).
 *
 * On a deployment that cannot take money (`usePlanFacts().checkout`), the card
 * keeps the facts and replaces the button with the same «purchases are paused»
 * sentence the pricing card shows, and a refusal from the door reads the same —
 * never «try again» (A2).
 */

import { AnnualCostNotice } from "./AnnualCostNotice"
import { PlanContact } from "@/components/monetization/PlanContact"
import { useEffect, useRef, useState } from "react"
import { Check, Crown } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { getUpgradeCopy } from "@/lib/monetization"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { planTierName, subscriptionCopy } from "@/lib/subscription-copy"
import { publicPricingContent } from "@/lib/pricing/public-pricing-content"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"
import { BillingTrustBox } from "./BillingTrustBox"
import { usePlanFacts } from "./PlanFactsProvider"
import { trialDisclosure } from "@/lib/pricing/trial-disclosure"

const DISMISS_KEY = "pw-carried-plan-dismissed"

/**
 * Plan id → the ONE customer-facing name. This map used to hold its own pair
 * («Starter»/«Plus»), which disagreed with every other surface and made «Plus»
 * the name of two different plans at two different prices. It now resolves
 * through `planTierName`, the single source.
 */
const PLAN_TIER: Record<string, "plus" | "pro"> = {
    "ph-plus": "plus",
    "ph-pro": "pro",
}

/**
 * What activating the plan adds over the free plan, in the plan's own words:
 * the included lines of its pricing card that the free card does not carry.
 * Derived, so a claim the pricing page drops disappears here too.
 */
export function carriedPlanAdditions(planId: string, language: "el" | "en"): string[] {
    const plans = publicPricingContent.policyholder.plans
    const plan = plans.find((p) => p.checkoutPlanId === planId)
    const free = plans.find((p) => p.key === "free")
    if (!plan) return []
    const freeLines = new Set((free?.features ?? []).filter((f) => f.included).map((f) => f.label.el))
    return plan.features
        .filter((f) => f.included && !freeLines.has(f.label.el))
        .map((f) => f.label[language])
}

interface CarriedPlanCardProps {
    planId: "ph-plus" | "ph-pro"
    billingPeriod: "monthly" | "annual"
    className?: string
}

export function CarriedPlanCard({ planId, billingPeriod, className = "" }: CarriedPlanCardProps) {
    const { language, t } = useLanguage()
    const copy = t.billing.carriedPlan
    const [visible, setVisible] = useState(false)
    const [starting, setStarting] = useState(false)
    // The door refused although the plan facts said it could take money.
    const [doorClosed, setDoorClosed] = useState(false)
    const viewedRef = useRef(false)

    const tier = PLAN_TIER[planId]
    // The trial this plan carries (PW-C02-D10): length from the plan row, price of the period that will be charged.
    const { tierPricing, checkout } = usePlanFacts()
    const facts = tier ? tierPricing(tier) : null
    const trial = facts ? trialDisclosure(facts.trialDays, billingPeriod === "annual" ? facts.annualEur : facts.monthlyEur, billingPeriod) : null
    const planLabel = tier ? planTierName(tier, language) : planId
    const lang: "el" | "en" = language === "en" ? "en" : "el"
    const additions = carriedPlanAdditions(planId, lang)
    const canBuy = checkout.available && !doorClosed

    useEffect(() => {
        try {
            if (window.localStorage.getItem(DISMISS_KEY)) return
        } catch {
            // storage unavailable — still show the card
        }
        setVisible(true)
        if (!viewedRef.current) {
            viewedRef.current = true
            trackJourneyEvent("upgrade_trigger_viewed", {
                trigger_source: "carried_plan",
                plan: planId,
                billing_period: billingPeriod,
                locale: language,
            })
        }
    }, [planId, billingPeriod, language])

    if (!visible) return null

    const startCheckout = async () => {
        if (starting) return
        setStarting(true)
        trackJourneyEvent("upgrade_trigger_clicked", {
            trigger_source: "carried_plan",
            plan: planId,
            billing_period: billingPeriod,
        })
        try {
            const res = await fetch("/api/v1/billing/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ planId, billingPeriod, returnTo: "/home", triggerSource: "carried_plan" }),
            })
            const json = await res.json()
            if (isCheckoutUnavailable(json)) {
                // Not a failure to retry: this deployment takes no payments.
                setDoorClosed(true)
                setStarting(false)
                return
            }
            const url = json?.data?.checkout_url
            if (res.ok && url) {
                trackJourneyEvent("checkout_started", {
                    trigger_source: "carried_plan",
                    plan: planId,
                    billing_period: billingPeriod,
                })
                window.location.href = url
                return
            }
        } catch (error) {
            console.error("[CarriedPlanCard] checkout failed", error)
        }
        // Reached on both a thrown request AND a non-ok/urlless response: the
        // button re-enabled silently, so a failed checkout was indistinguishable
        // from a slow one and the user just clicked again.
        toast.error(copy.checkoutFailed)
        setStarting(false)
    }

    const dismiss = () => {
        trackJourneyEvent("paywall_dismissed", {
            trigger_source: "carried_plan",
            plan: planId,
        })
        try {
            window.localStorage.setItem(DISMISS_KEY, "1")
        } catch {
            // storage unavailable — dismiss for this render only
        }
        setVisible(false)
    }

    return (
        <div className={`pw-card relative overflow-hidden border-primary/30 p-5 ${className}`}>
            <div className="pointer-events-none absolute inset-0 bg-primary/5" />
            <div className="relative">
                <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-primary-soft">
                        <Crown className="h-4 w-4 text-primary dark:text-mint" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-black dark:text-white">
                            {copy.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-black/60 dark:text-white/65">
                            {copy.body.replace("{plan}", planLabel)}
                        </p>
                        {facts && (
                            <p className="mt-1 text-sm font-semibold text-foreground">
                                {formatPlanPrice(billingPeriod === "annual" ? facts.annualEur : facts.monthlyEur, lang)}
                                {" · "}{subscriptionCopy.billing[billingPeriod][lang]}
                            </p>
                        )}
                        {facts && billingPeriod === "annual" && (
                            <AnnualCostNotice monthly={facts.monthlyEur} annual={facts.annualEur} language={lang} />
                        )}
                        {additions.length > 0 && (
                            <>
                                <p className="mt-2 text-xs font-semibold text-black/70 dark:text-white/75">{copy.addsTitle}</p>
                                <ul className="mt-1 space-y-1" data-carried-plan-claims={planId}>
                                    {additions.map((line) => (
                                        <li key={line} className="flex items-start gap-1.5 text-xs leading-relaxed text-black/60 dark:text-white/65">
                                            <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary dark:text-mint" />
                                            <span>{line}</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                </div>
                {canBuy && trial && (
                    <p className="mt-2 text-xs font-semibold text-primary dark:text-mint">{trial[language === "en" ? "en" : "el"]}</p>
                )}
                {!canBuy && (
                    <p
                        role="status"
                        data-checkout-unavailable={checkout.reason ?? "refused"}
                        className="mt-3 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs leading-snug text-muted-foreground"
                    >
                        {checkoutUnavailableSentence(checkout.reason, language)}
                        <PlanContact language={language} plan={planLabel} billing={billingPeriod} />
                    </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    {canBuy && (
                        <button
                            type="button"
                            onClick={startCheckout}
                            disabled={starting}
                            className="pw-primary-button min-h-11"
                        >
                            <Crown className="h-3.5 w-3.5" />
                            {copy.cta.replace("{plan}", planLabel)}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={dismiss}
                        className="inline-flex min-h-11 items-center text-xs font-semibold text-black/60 hover:text-black/70 dark:text-white/55 dark:hover:text-white/75"
                    >
                        {copy.dismiss}
                    </button>
                </div>
                {canBuy && (
                    <div className="mt-3">
                        <BillingTrustBox text={getUpgradeCopy("full_ai_policy_analysis", language).trust} />
                    </div>
                )}
            </div>
        </div>
    )
}
