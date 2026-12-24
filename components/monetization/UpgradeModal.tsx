"use client"
import { PlanOpening } from "@/components/monetization/PlanOpening"
import { PLAN_ID_BY_TIER_KEY } from "@/lib/pricing/plan-defaults"
import { planTierName } from "@/lib/subscription-copy"

/**
 * Context-aware upgrade modal — the standard paid-conversion surface.
 * Opens IN PLACE at the trigger (no navigation), shows the benefit that
 * prompted it, and offers ONLY the plans that unlock it: Family (code `pro`)
 * always, as the primary CTA; Plus (code `plus`) as the cheaper secondary entry
 * only when `tierUnlocks("plus", FEATURE_GATES[featureKey])` — the same
 * predicate the server gates read. Until Nov 2026 Plus was offered on every
 * paywall, so a person could buy it from the deep-analysis paywall and stay
 * locked out (journeys audit 2026-11-25, A3). Hands off to Stripe Checkout with
 * a same-origin return path so the user lands back on the exact feature after
 * paying (/upgrade/success).
 *
 * On a deployment that cannot take money (`usePlanFacts().checkout`, i.e.
 * `publicCheckoutAvailability()`), the prices stay — they are true — and the
 * buttons give way to the same «purchases are paused» sentence the pricing card
 * shows (A2). A refusal the door returns anyway reads the same, never «try again».
 */

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Check, Crown, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Modal } from "@/components/ui/Modal"
import { useLanguage } from "@/contexts/LanguageContext"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import {
    FEATURE_GATES,
    getUpgradeCopy,
    tierUnlocks,
    type FeatureKey,
} from "@/lib/monetization"
import type { PlanTier } from "@/types/subscription-entitlements"
import { BillingPeriodPicker } from "./BillingPeriodPicker"
import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { annualSavingsLabel } from "@/lib/pricing/annual-savings"
import { trialDisclosure } from "@/lib/pricing/trial-disclosure"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"
import { BillingTrustBox } from "./BillingTrustBox"
import { PlanBadge } from "./PlanBadge"
import { usePlanFacts } from "./PlanFactsProvider"

const MODAL_COPY = {
    monthly: { el: "Μηνιαία", en: "Monthly" },
    annual: { el: "Ετήσια", en: "Annual" },
    perMonth: { el: "/μήνα", en: "/month" },
    perYear: { el: "/έτος", en: "/year" },
    currentPlan: { el: "Τρέχον πλάνο", en: "Current plan" },
    // «Πιο δημοφιλές» and «Καλύτερη αξία» are gone: a popularity fact with no
    // users behind it, and a comparison with no row in docs/content/CLAIMS.md —
    // on a modal that now often offers ONE plan, compared with nothing (A3).
    recommendedTag: { el: "Προτείνεται", en: "Recommended" },
    // The TIER NAME is not written here. It used to be — «Plus» for code key
    // `pro` and «Starter» for `plus` — which made «Plus» the name of two
    // different plans at two different prices, because every other surface
    // calls `plus` "Plus" and `pro` "Family". A customer could read €4.99
    // against «Plus» on /upgrade and be charged €8.99 for «Plus» here.
    // `planTierName` is the one source; these are only the verbs.
    plusPrefix: { el: "Συνέχεια με {plan} —", en: "Continue with {plan} —" },
    starterPrefix: { el: "Ξεκινήστε με {plan} —", en: "Start with {plan} —" },
    notNow: { el: "Όχι τώρα", en: "Not now" },
    checkoutError: { el: "Η μετάβαση στην πληρωμή απέτυχε. Δοκιμάστε ξανά.", en: "Could not start checkout. Please try again." },
    close: { el: "Κλείσιμο", en: "Close" },
    redirecting: { el: "Μετάβαση στην ασφαλή πληρωμή…", en: "Redirecting to secure payment…" },
} as const

const pick = (pair: { el: string; en: string }, language: string) =>
    language === "el" ? pair.el : pair.en

export interface UpgradeModalProps {
    isOpen: boolean
    onClose: () => void
    featureKey: FeatureKey
    /** Where "success" should return the user; defaults to the current path. */
    returnTo?: string
    /** Analytics source, e.g. "policy_qa" or "wallet_add". */
    triggerSource: string
}

export function UpgradeModal({ isOpen, onClose, featureKey, returnTo, triggerSource }: UpgradeModalProps) {
    const { language } = useLanguage()
    // Live admin-managed prices (PlanFactsProvider), PLAN_PRICING as fallback.
    const { tierPricing, checkout } = usePlanFacts()
    // Review cards quote the lowest qualifying annual plan. Keep that offer
    // consistent across the badge, trial, contact link and checkout payload.
    const review = featureKey === "insurance_review" || featureKey === "household_review"
    const recommendedTier = review ? FEATURE_GATES[featureKey].requiredPlan : "pro"
    const recommended = tierPricing(recommendedTier)
    const STARTER = tierPricing("plus")
    const pathname = usePathname()
    const copy = getUpgradeCopy(featureKey, language)

    const [tier, setTier] = useState<PlanTier>("free")
    const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">(review ? "annual" : "monthly")
    const [redirectingPlan, setRedirectingPlan] = useState<string | null>(null)
    // The door refused because this deployment cannot take money, although the
    // plan facts said it could (no provider, or the deployment changed under an
    // open tab). The modal then says what the pricing card says.
    const [doorClosed, setDoorClosed] = useState(false)

    const effectiveReturn = returnTo || pathname || "/wallet"

    useEffect(() => {
        if (!isOpen) return
        trackJourneyEvent("upgrade_modal_opened", {
            plan: tier,
            trigger_source: triggerSource,
            screen: pathname || undefined,
            feature_requested: featureKey,
            locale: language,
        })
        trackJourneyEvent("plus_recommended_seen", {
            trigger_source: triggerSource,
            feature_requested: featureKey,
            locale: language,
        })
        fetch("/api/v1/tokens/usage")
            .then((res) => (res.ok ? res.json() : null))
            .then((payload) => {
                const resolved = payload?.data?.tier || payload?.tier
                if (resolved === "free" || resolved === "plus" || resolved === "pro") setTier(resolved)
            })
            .catch(() => { /* keep free default */ })
    }, [isOpen])

    const selectPeriod = (period: "monthly" | "annual") => {
        setBillingPeriod(period)
        trackJourneyEvent("billing_period_selected", {
            billing_period: period,
            feature_requested: featureKey,
            trigger_source: triggerSource,
        })
    }

    const startCheckout = async (
        planId: string,
        planKey: "plus" | "pro",
        selectEvent: "plus_selected" | "starter_selected",
    ) => {
        setRedirectingPlan(planId)
        trackJourneyEvent(selectEvent, {
            plan: planKey,
            billing_period: billingPeriod,
            trigger_source: triggerSource,
            feature_requested: featureKey,
            locale: language,
        })
        trackJourneyEvent("plan_selected", {
            plan: planKey,
            billing_period: billingPeriod,
            trigger_source: triggerSource,
            feature_requested: featureKey,
        })
        trackJourneyEvent("checkout_started", {
            plan: planKey,
            billing_period: billingPeriod,
            trigger_source: triggerSource,
            feature_requested: featureKey,
            locale: language,
        })
        try {
            const res = await fetch("/api/v1/billing/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    planId,
                    billingPeriod,
                    returnTo: effectiveReturn,
                    triggerSource,
                    feature: featureKey,
                }),
            })
            const payload = await res.json()
            if (isCheckoutUnavailable(payload)) {
                setRedirectingPlan(null)
                setDoorClosed(true)
                return
            }
            const url = payload?.data?.checkout_url || payload?.checkout_url
            if (!res.ok || !url) throw new Error("NO_CHECKOUT_URL")
            window.location.href = url
        } catch {
            setRedirectingPlan(null)
            toast.error(pick(MODAL_COPY.checkoutError, language))
        }
    }

    const handleDismiss = () => {
        trackJourneyEvent("paywall_dismissed", {
            feature_requested: featureKey,
            trigger_source: triggerSource,
        })
        onClose()
    }

    const suffix = billingPeriod === "annual" ? pick(MODAL_COPY.perYear, language) : pick(MODAL_COPY.perMonth, language)
    const primaryPrice = billingPeriod === "annual" ? recommended.annualEur : recommended.monthlyEur
    const starterPrice = billingPeriod === "annual" ? STARTER.annualEur : STARTER.monthlyEur
    // A saving is derived from the two prices (H-021), and shown only for the period it applies to.
    const primarySaving = billingPeriod === "annual" ? annualSavingsLabel(recommended.monthlyEur, recommended.annualEur) : null
    const starterSaving = billingPeriod === "annual" ? annualSavingsLabel(STARTER.monthlyEur, STARTER.annualEur) : null
    // Length from the plan row, price of the chosen period, conversion and the way out (PW-C02-D10).
    const primaryTrial = trialDisclosure(recommended.trialDays, primaryPrice, billingPeriod)
    const isRedirecting = redirectingPlan !== null
    // Only a plan that unlocks THIS feature is offered, and never the plan the
    // person already holds. Avoid repeating Plus as a second option.
    const offerStarter = recommendedTier !== "plus" && tier === "free" && tierUnlocks("plus", FEATURE_GATES[featureKey])
    const canBuy = checkout.available && !doorClosed
    const unavailableSentence = checkoutUnavailableSentence(checkout.reason, language)

    return (
        <Modal isOpen={isOpen} onClose={handleDismiss} ariaLabelledBy="upgrade-modal-title" closeLabel={pick(MODAL_COPY.close, language)}>
            <div className="p-6 sm:p-8">
                {/* Screen-reader announcement while the Stripe redirect is in flight */}
                <span className="sr-only" aria-live="polite">
                    {isRedirecting ? pick(MODAL_COPY.redirecting, language) : doorClosed ? unavailableSentence : ""}
                </span>
                {/* Header */}
                <div className="text-center">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft">
                        <Crown className="h-6 w-6 text-primary dark:text-mint" />
                    </div>
                    <h2 id="upgrade-modal-title" className="mt-4 text-xl font-black text-foreground">{copy.headline}</h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>
                </div>

                {/* Current → recommended */}
                <div className="mt-5 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        {pick(MODAL_COPY.currentPlan, language)}: <PlanBadge tier={tier} />
                    </span>
                    <span aria-hidden>→</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <PlanBadge tier={recommendedTier} />
                    </span>
                </div>
                <p className="mt-1 text-center text-kicker font-bold uppercase tracking-widest text-primary dark:text-mint">
                    {pick(MODAL_COPY.recommendedTag, language)}
                </p>

                {/* Benefits */}
                <ul className="mt-5 space-y-2">
                    {copy.benefits.map((benefit, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                            <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary dark:text-mint" />
                            {benefit}
                        </li>
                    ))}
                </ul>

                <div className="mt-5">
                    <BillingPeriodPicker value={billingPeriod} onChange={selectPeriod} />
                </div>

                {/* Primary CTA for the recommended plan */}
                {canBuy ? (
                    <button
                        type="button"
                        onClick={() => startCheckout(recommended.planId, recommendedTier, recommendedTier === "plus" ? "starter_selected" : "plus_selected")}
                        disabled={isRedirecting}
                        aria-busy={redirectingPlan === recommended.planId}
                        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground shadow-xl shadow-primary/25 transition-all hover:bg-primary-hover disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                    >
                        {redirectingPlan === recommended.planId && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                        {pick(MODAL_COPY.plusPrefix, language).replace("{plan}", planTierName(recommendedTier, language))} {formatPlanPrice(primaryPrice, language)}{suffix}
                    </button>
                ) : (
                    /* The price is true; the offer to buy is not, on this deployment. */
                    <p className="mt-5 text-center text-sm font-bold text-foreground">
                        {planTierName(recommendedTier, language)} — {formatPlanPrice(primaryPrice, language)}{suffix}
                    </p>
                )}
                {canBuy && primaryTrial && (
                    <p className="mt-1.5 text-center text-xs font-semibold text-primary dark:text-mint">
                        {pick(primaryTrial, language)}
                    </p>
                )}

                {billingPeriod === "annual" && <AnnualCostNotice monthly={recommended.monthlyEur} annual={recommended.annualEur} language={language} />}
                {primarySaving && (
                    <p className="mt-1.5 text-center text-xs text-muted-foreground">{pick(primarySaving, language)}</p>
                )}

                {/* Secondary CTA — Plus (cheaper entry), ONLY where Plus unlocks this feature */}
                {offerStarter && (canBuy ? (
                    <button
                        type="button"
                        onClick={() => startCheckout(STARTER.planId, "plus", "starter_selected")}
                        disabled={isRedirecting}
                        aria-busy={redirectingPlan === STARTER.planId}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-transparent py-3.5 text-sm font-bold text-foreground transition-all hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                        {redirectingPlan === STARTER.planId && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                        {pick(MODAL_COPY.starterPrefix, language).replace("{plan}", planTierName("plus", language))} {formatPlanPrice(starterPrice, language)}{suffix}
                    </button>
                ) : (
                    <p className="mt-3 text-center text-sm font-bold text-foreground">
                        {planTierName("plus", language)} — {formatPlanPrice(starterPrice, language)}{suffix}
                    </p>
                ))}

                {offerStarter && billingPeriod === "annual" && <AnnualCostNotice monthly={STARTER.monthlyEur} annual={STARTER.annualEur} language={language} />}
                {offerStarter && starterSaving && (
                    <p className="mt-1.5 text-center text-xs text-muted-foreground">{pick(starterSaving, language)}</p>
                )}

                {!canBuy && (
                    <div
                        data-checkout-unavailable={checkout.reason ?? "refused"}
                        className="mt-4 rounded-xl border border-border bg-muted/40 px-4 py-3 text-caption leading-snug text-muted-foreground"
                    >
                        {unavailableSentence}
                        <PlanOpening language={language} plan={planTierName(recommendedTier, language)} planId={PLAN_ID_BY_TIER_KEY[recommendedTier]} billing={billingPeriod} />
                        {offerStarter && <PlanOpening language={language} plan={planTierName("plus", language)} planId={PLAN_ID_BY_TIER_KEY.plus} billing={billingPeriod} />}
                    </div>
                )}

                {/* Tertiary — dismiss */}
                <button
                    type="button"
                    onClick={handleDismiss}
                    disabled={isRedirecting}
                    className="mt-3 min-h-11 w-full rounded text-center text-sm text-muted-foreground underline transition-colors hover:text-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                    {pick(MODAL_COPY.notNow, language)}
                </button>

                <div className="mt-4">
                    {canBuy && <BillingTrustBox text={copy.trust} />}
                </div>
            </div>
        </Modal>
    )
}
