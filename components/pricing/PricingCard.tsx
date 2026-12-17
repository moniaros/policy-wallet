"use client"

import { PlanContact } from "@/components/monetization/PlanContact"
import React from "react"
import { Check, Sparkles, X } from "lucide-react"
import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { trialDisclosure } from "@/lib/pricing/trial-disclosure"
// The «purchases are paused» sentence is shared with every in-app upgrade door,
// so the card and the modal can never say two different things.
import { CHECKOUT_UNAVAILABLE_COPY as CHECKOUT_UNAVAILABLE } from "@/lib/pricing/checkout-unavailable-copy"
import { canComparePolicies, OVERLAP_SCOPE } from "@/lib/pricing/public-pricing-content"
import type {
    BillingPeriod,
    LocalizedText,
    PublicPricingPlan,
} from "@/lib/pricing/public-pricing-content"

const START_FREE: LocalizedText = { el: "Ξεκινήστε με το δωρεάν πλάνο", en: "Start on the free plan" }
const WAIT_LABEL: LocalizedText = { el: "Παρακαλώ περιμένετε...", en: "Please wait..." }

const NOT_INCLUDED_LABEL: LocalizedText = { el: "Δεν περιλαμβάνεται: ", en: "Not included: " }

export interface PricingCardProps {
    plan: PublicPricingPlan
    language: "el" | "en"
    billingPeriod: BillingPeriod
    actionLabel: LocalizedText
    allowFreeSignup?: boolean
    isLoading?: boolean
    onSelectPlan: (plan: PublicPricingPlan) => void
    className?: string
}

export function PricingCard({
    plan,
    language,
    billingPeriod,
    actionLabel,
    allowFreeSignup = false,
    isLoading = false,
    onSelectPlan,
    className = "",
}: PricingCardProps) {
    const annualAvailable = Boolean(plan.pricing.annual)
    const displayAnnual = billingPeriod === "annual" && annualAvailable
    const pricing = displayAnnual ? plan.pricing.annual! : plan.pricing.monthly
    // The trial, its length and what follows it, read from the plan row (PW-C02-D10).
    const trial = trialDisclosure(plan.trialDays ?? 0, pricing.value, displayAnnual ? "annual" : "monthly")

    return (
        <div
            className={`relative flex-1 rounded-2xl p-6 sm:p-8 transition-colors duration-200 motion-reduce:transition-none ${
                plan.isHighlighted
                    ? "border-2 border-[#29685B] bg-[#F0FDF4] shadow-xl shadow-[#29685B]/10 dark:border-[#89D9B2]/60 dark:bg-slate-900"
                    : "border border-slate-200 dark:border-white/10 bg-white hover:border-[#A7F3D0] dark:border-slate-700 dark:bg-slate-900 dark:hover:border-[#89D9B2]/50"
            } ${className}`}
        >
            {plan.badge && !isLoading && (
                <div className="absolute -top-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#29685B] px-4 py-1.5 text-sm font-bold text-white shadow-lg">
                    <Sparkles className="h-4 w-4" />
                    {plan.badge[language]}
                </div>
            )}

            <div className="mb-6 text-center">
                <h3 className="mb-2 [overflow-wrap:anywhere] text-2xl font-bold text-slate-900 dark:text-white">{plan.name[language]}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">{plan.description[language]}</p>
            </div>

            <div className="mb-8 text-center">
                <div className="flex items-baseline justify-center gap-1">
                    <span className="text-5xl font-bold text-slate-900 dark:text-white">{formatPlanPrice(pricing.value, language)}</span>
                    <span className="text-lg text-slate-600 dark:text-slate-400">{pricing.period[language]}</span>
                </div>
                {displayAnnual && plan.pricing.annual?.savings && (
                    <p className="mt-2 text-xs font-semibold text-[#29685B] dark:text-[#89D9B2]">
                        {plan.pricing.annual.savings[language]}
                    </p>
                )}
                {displayAnnual && <AnnualCostNotice monthly={plan.pricing.monthly.value} annual={pricing.value} language={language} />}
                {!plan.checkoutUnavailableReason && trial && (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{trial[language]}</p>
                )}
            </div>

            <ul className="mb-8 space-y-3">
                {plan.features.filter(feature => feature.claim !== "duplicateDetection" || canComparePolicies(plan)).map((feature, idx) => (
                    <li
                        key={`${plan.key}-${idx}`}
                        className={`flex items-start gap-3 ${
                            feature.highlight
                                ? "font-semibold text-[#29685B] dark:text-[#89D9B2]"
                                : "text-slate-700 dark:text-slate-300"
                        }`}
                    >
                        {feature.included ? (
                            <Check
                                className={`mt-0.5 h-5 w-5 flex-shrink-0 ${
                                    feature.highlight
                                        ? "text-[#29685B] dark:text-[#89D9B2]"
                                        : "text-slate-800 dark:text-slate-200"
                                }`}
                            />
                        ) : (
                            <X aria-hidden className="mt-0.5 h-5 w-5 flex-shrink-0 text-slate-500 dark:text-slate-400" />
                        )}
                        <span className="text-sm leading-tight">
                            {/* The X icon alone is invisible to screen readers
                                and text extractors — without this prefix the
                                Free card READS as including full AI analysis. */}
                            {!feature.included && (
                                <span className="sr-only">{NOT_INCLUDED_LABEL[language]}</span>
                            )}
                            {feature.label[language]}
                            {feature.claim === "duplicateDetection" && (
                                <span className="mt-1 block text-xs leading-normal">{OVERLAP_SCOPE[language]}</span>
                            )}
                        </span>
                    </li>
                ))}
            </ul>

            {plan.checkoutUnavailableReason ? (
                /* This deployment cannot complete a purchase of this plan, so
                   it does not offer one. The price above still stands — it is
                   true — and a button that opened a sandbox checkout would be
                   the false half (lib/pricing/stripe-mode.ts). */
                <div
                    data-checkout-unavailable={plan.checkoutUnavailableReason}
                    className="mb-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-caption leading-snug text-muted-foreground"
                >
                    {CHECKOUT_UNAVAILABLE[plan.checkoutUnavailableReason][language]}
                    <PlanContact language={language} plan={plan.name[language]} billing={displayAnnual ? "annual" : "monthly"} />
                </div>
            ) : null}
            {(!plan.checkoutUnavailableReason || allowFreeSignup) && (
                <button
                    onClick={() => onSelectPlan(plan)}
                    disabled={isLoading}
                    className={`w-full cursor-pointer ${
                        plan.isHighlighted ? "pw-primary-button" : "pw-secondary-button"
                    } pw-btn-lg ${isLoading ? "cursor-not-allowed opacity-60" : ""}`}
                >
                    {isLoading ? WAIT_LABEL[language] : plan.checkoutUnavailableReason ? START_FREE[language] : actionLabel[language]}
                </button>
            )}
        </div>
    )
}

