"use client"

import { PlanFinder } from "@/components/pricing/PlanFinder"
import type { PublicPricingPlan } from "@/lib/pricing/public-pricing-content"
import { IntelligenceLink } from "@/components/intelligence/IntelligenceLink"
import { CONTACT_ONLY_PLAN_IDS } from "@/lib/pricing/plan-defaults"
import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Check, Loader2, Users, Zap, Crown, Building2, ChevronLeft } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { upgradeSubscription } from "../../account/actions"
import { usePlanFacts } from "@/components/monetization/PlanFactsProvider"
import { PlanOpening } from "@/components/monetization/PlanOpening"
import { BillingPeriodPicker } from "@/components/monetization/BillingPeriodPicker"
import { annualSavingsLabel } from "@/lib/pricing/annual-savings"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"

const PRICING_COPY = {
    redirecting: { el: "Μετάβαση σε ασφαλή πληρωμή...", en: "Redirecting to secure payment..." },
    genericError: { el: "Κάτι πήγε στραβά.", en: "Something went wrong." },
    freeBadge: { el: "Δωρεάν", en: "Free" },
    agencyBadge: { el: "Πρακτορείο", en: "Agency" },
} as const

const pick = (pair: { el: string; en: string }, language: string) =>
    language === "el" ? pair.el : pair.en

const AGENT_PLANS = [
    {
        id: "agent-free",
        tier: "agent_free",
        icon: Users,
        priceEur: 0,
        features: {
            en: [
                "10 customers",
                "5 analyses a month",
                "Basic client view",
                "Manual opportunity tracking",
                "Collaboration threads",
            ],
            el: [
                "10 πελάτες",
                "5 αναλύσεις τον μήνα",
                "Βασική εικόνα πελατών",
                "Χειροκίνητη διαχείριση ευκαιριών",
                "Νήματα συνεργασίας",
            ],
        },
    },
    {
        id: "agent-starter",
        tier: "agent_starter",
        icon: Zap,
        priceEur: 29,
        popular: true,
        features: {
            en: [
                "100 customers",
                "50 AI analyses/month",
                "Revenue pipeline with values",
                "Renewal alerts",
                "5 questionnaire templates",
                "Bulk import (100 rows)",
            ],
            el: [
                "100 πελάτες",
                "50 AI αναλύσεις/μήνα",
                "Ροή εσόδων με αξίες",
                "Ειδοποιήσεις ανανέωσης",
                "5 πρότυπα ερωτηματολογίων",
                "Μαζική εισαγωγή (100 γραμμές)",
            ],
        },
    },
    {
        id: "agent-pro",
        tier: "agent_pro",
        icon: Crown,
        priceEur: 79,
        features: {
            en: [
                "500 customers",
                "150 AI analyses/month",
                "Full pipeline + commission tracking",
                "Renewal automation",
                "Unlimited questionnaires",
                "Team (3 agents)",
                "Cross-sell intelligence",
            ],
            el: [
                "500 πελάτες",
                "150 AI αναλύσεις/μήνα",
                "Πλήρης ροή εσόδων + παρακολούθηση προμήθειας",
                "Αυτοματοποίηση ανανεώσεων",
                "Απεριόριστα ερωτηματολόγια",
                "Ομάδα (3 σύμβουλοι)",
                "Ευκαιρίες πώλησης",
            ],
        },
    },
    {
        id: "agent-agency",
        tier: "agency",
        icon: Building2,
        priceEur: 199,
        features: {
            en: [
                "Unlimited customers & agents",
                "400 AI analyses a month",
                "Unlimited bulk import",
                "Support by email",
                "All Pro features included",
            ],
            el: [
                "Απεριόριστοι πελάτες & σύμβουλοι",
                "400 αναλύσεις AI τον μήνα",
                "Απεριόριστη μαζική εισαγωγή",
                "Υποστήριξη μέσω email",
                "Όλα τα Pro χαρακτηριστικά",
            ],
        },
    },
]

const copy = {
    en: {
        title: "Agent plans",
        subtitle: "Choose the plan that fits your brokerage. Upgrade anytime.",
        free: "Free",
        month: "/month",
        year: "/year",
        currentPlan: "Current plan",
        upgradeTo: "Upgrade to",
        switchPlan: "Switch to this plan",
        getStarted: "Get Started",
        contact: "Contact Sales",
        popular: "Recommended",
        backToDashboard: "Back to Dashboard",
        vatNote: "Prices include 24% Greek VAT — the amount shown is exactly what you're charged.",
        vatIncluded: "incl. VAT",
        recurringNote: "Paid plans renew automatically, each month or each year, until you stop them.",
    },
    el: {
        title: "Πλάνα συμβούλων",
        subtitle: "Επιλέξτε το πλάνο που ταιριάζει στο πρακτορείο σας. Αναβαθμίστε ανά πάσα στιγμή.",
        free: "Δωρεάν",
        month: "/μήνα",
        year: "/έτος",
        currentPlan: "Τρέχον πλάνο",
        upgradeTo: "Αναβάθμιση σε",
        switchPlan: "Αλλαγή σε αυτό το πλάνο",
        getStarted: "Ξεκινήστε",
        contact: "Επικοινωνία",
        popular: "Προτείνεται",
        backToDashboard: "Πίσω στην αρχική",
        vatNote: "Οι τιμές περιλαμβάνουν 24% ΦΠΑ — το ποσό που βλέπετε είναι ακριβώς αυτό που χρεώνεστε.",
        vatIncluded: "με ΦΠΑ",
        recurringNote: "Τα επί πληρωμή πλάνα ανανεώνονται αυτόματα, κάθε μήνα ή έτος, μέχρι να τα διακόψετε.",
    },
}

export function AgentPricingClient({
    currentTier,
    // Live admin-managed prices by plan id (from the server page's catalog
    // fetch); the in-file priceEur literals are only the render fallback.
    prices,
    plans,
    initialBilling = "monthly",
    notice,
}: {
    plans?: PublicPricingPlan[]
    currentTier: string
    prices?: Record<string, { monthly: number; annual: number }>
    /** The period picked on /pricing, carried through sign-up. */
    initialBilling?: "monthly" | "annual"
    /** About the plan the advisor already has: a failed payment, or what a switch does to it. */
    notice?: ReactNode
}) {
    const router = useRouter()
    const { language } = useLanguage()
    const t = copy[language === "el" ? "el" : "en"]
    const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null)
    const [billing, setBilling] = useState(initialBilling)
    const monthlyFor = (plan: { id: string; priceEur: number }) => prices?.[plan.id]?.monthly ?? plan.priceEur
    /** Yearly is offered only where the live row carries a yearly price; the rest stay monthly. */
    const annualFor = (plan: { id: string; priceEur: number }) => (monthlyFor(plan) > 0 && prices?.[plan.id]?.annual) || null
    const hasAnnual = AGENT_PLANS.some((plan) => annualFor(plan))
    const periodFor = (plan: { id: string; priceEur: number }) => (billing === "annual" && annualFor(plan) ? "annual" : "monthly")
    const priceFor = (plan: { id: string; priceEur: number }) =>
        periodFor(plan) === "annual" ? annualFor(plan)! : monthlyFor(plan)
    // Can this deployment take money (lib/pricing/stripe-mode.ts)? A paid plan
    // keeps its price and loses its button when it cannot, as on /pricing.
    const { checkout } = usePlanFacts()
    const [checkoutRefused, setCheckoutRefused] = useState(false)
    const canBuy = checkout.available && !checkoutRefused

    const handleUpgrade = async (planId: string, period: "monthly" | "annual") => {
        // Agency is a contact plan: the button says "Contact Sales" and must
        // do exactly that — this used to fire a real €99.99 Stripe checkout.
        if (CONTACT_ONLY_PLAN_IDS.has(planId)) {
            router.push("/contact")
            return
        }
        setLoadingPlanId(planId)
        try {
            // Return to the agent dashboard after a successful upgrade.
            const result = await upgradeSubscription(planId, period, "/dashboard/agent")
            if (isCheckoutUnavailable(result)) {
                setCheckoutRefused(true)
                return
            }
            if (result.error) {
                toast.error(result.error)
                return
            }
            if (result.url) {
                toast.success(pick(PRICING_COPY.redirecting, language))
                setTimeout(() => { window.location.href = result.url! }, 800)
            }
        } catch {
            toast.error(pick(PRICING_COPY.genericError, language))
        } finally {
            setLoadingPlanId(null)
        }
    }

    return (
        <div className="pb-20">
            <div className="mx-auto max-w-7xl px-4 py-6">
                <button
                    onClick={() => router.push("/dashboard/agent")}
                    className="inline-flex items-center gap-1 text-sm mb-6 min-h-11 text-muted-foreground hover:text-foreground transition-colors"
                >
                    <ChevronLeft className="w-4 h-4" />
                    {t.backToDashboard}
                </button>

                <div className="mb-8 text-center">
                    <h1 className="text-h1 font-semibold tracking-tight text-foreground">
                        {t.title}
                    </h1>
                    <p className="text-muted-foreground mt-2 max-w-lg mx-auto">
                        {t.subtitle}
                    </p>
                </div>

                {notice && <div className="mx-auto mb-6 max-w-2xl">{notice}</div>}

                {hasAnnual && (
                    <div className="mx-auto mb-8 max-w-xs">
                        <BillingPeriodPicker value={billing} onChange={setBilling} />
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                    {AGENT_PLANS.map((plan) => {
                        const Icon = plan.icon
                        const features = plan.features[language === "el" ? "el" : "en"]
                        const isCurrent = plan.tier === currentTier
                        const saving = periodFor(plan) === "annual" ? annualSavingsLabel(monthlyFor(plan), priceFor(plan)) : null
                        const isDowngrade = AGENT_PLANS.indexOf(plan) < AGENT_PLANS.findIndex((p) => p.tier === currentTier)

                        return (
                            <div
                                key={plan.id}
                                id={"plan-" + plan.id}
                                tabIndex={-1}
                                className={`relative scroll-mt-24 rounded-2xl border p-6 flex flex-col ${plan.id === "agent-free" ? "max-md:order-last" : ""} target:ring-2 target:ring-primary target:ring-offset-4 ${
                                    isCurrent
                                        ? "border-primary/60 bg-card ring-2 ring-primary/30"
                                        : plan.popular
                                            ? "border-primary bg-primary-tint ring-2 ring-primary/20"
                                            : "border-border bg-card"
                                }`}
                            >
                                {plan.popular && !isCurrent && (
                                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground whitespace-nowrap px-3 py-1 text-caption font-semibold rounded-full">
                                        {t.popular}
                                    </div>
                                )}
                                {isCurrent && (
                                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-foreground text-background whitespace-nowrap px-3 py-1 text-caption font-semibold rounded-full">
                                        {t.currentPlan}
                                    </div>
                                )}

                                <div className="flex items-center gap-3 mb-4">
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                        plan.popular
                                            ? "bg-primary text-primary-foreground"
                                            : "bg-muted text-foreground"
                                    }`}>
                                        <Icon className="w-5 h-5" />
                                    </div>
                                    <h2 className="text-title font-semibold text-foreground">
                                        {plan.tier === "agent_free" && pick(PRICING_COPY.freeBadge, language)}
                                        {plan.tier === "agent_starter" && "Starter"}
                                        {plan.tier === "agent_pro" && "Pro"}
                                        {plan.tier === "agency" && pick(PRICING_COPY.agencyBadge, language)}
                                    </h2>
                                </div>

                                <div className="mb-6">
                                    <span className="text-h1 font-semibold tabular-nums text-foreground">
                                        {priceFor(plan) === 0 ? t.free : formatPlanPrice(priceFor(plan), language)}
                                    </span>
                                    {priceFor(plan) > 0 && (
                                        <span className="text-muted-foreground text-sm">
                                            {periodFor(plan) === "annual" ? t.year : t.month} <span className="text-muted-foreground">{t.vatIncluded}</span>
                                        </span>
                                    )}
                                </div>

                                {saving && <p className="-mt-4 mb-6 text-caption font-semibold text-primary dark:text-mint">{pick(saving, language)}</p>}


                                <ul className="space-y-2.5 mb-8 flex-1">
                                    {features.map((feature, i) => (
                                        <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                                            <Check className="w-4 h-4 text-primary dark:text-mint mt-0.5 flex-shrink-0" />
                                            {feature}
                                        </li>
                                    ))}
                                </ul>

                                {!canBuy && !isCurrent && priceFor(plan) > 0 && plan.tier !== "agency" ? (
                                    <div
                                        data-checkout-unavailable={checkout.reason ?? "refused"}
                                        className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs leading-snug text-muted-foreground"
                                    >
                                        {checkoutUnavailableSentence(checkout.reason, language)}
                                        <PlanOpening language={language} plan={plan.tier === "agent_pro" ? "Pro" : "Starter"} planId={plan.id} billing={periodFor(plan)} />
                                    </div>
                                ) : priceFor(plan) === 0 && !isCurrent ? null : (
                                <button
                                    onClick={() => handleUpgrade(plan.id, periodFor(plan))}
                                    disabled={loadingPlanId !== null || isCurrent}
                                    className={`w-full min-h-11 rounded-full py-3 text-sm font-semibold transition-all disabled:opacity-50 ${
                                        isCurrent
                                            ? "bg-muted text-muted-foreground cursor-default"
                                            : plan.popular
                                                ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                                                : priceFor(plan) === 0
                                                    ? "bg-muted text-foreground hover:bg-accent"
                                                    : "bg-foreground text-background hover:opacity-90"
                                    }`}
                                >
                                    {isCurrent ? (
                                        t.currentPlan
                                    ) : loadingPlanId === plan.id ? (
                                        <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                                    ) : priceFor(plan) === 0 ? (
                                        t.getStarted
                                    ) : plan.tier === "agency" ? (
                                        t.contact
                                    ) : isDowngrade ? (
                                        t.switchPlan
                                    ) : (
                                        `${t.upgradeTo} ${plan.tier === "agent_pro" ? "Pro" : "Starter"}`
                                    )}
                                </button>
                                )}
                            </div>
                        )
                    })}
                </div>

                {plans && (
                    <div className="mt-8">
                        <PlanFinder workspace audience="agent" plans={plans} language={language} period={billing} onPeriod={setBilling} plansAbove />
                    </div>
                )}

                <p className="text-center text-xs text-muted-foreground mt-8">
                    {t.vatNote}
                </p>
                <p className="text-center text-xs text-muted-foreground mt-1.5">
                    {t.recurringNote}
                </p>

                {/* A separate purchase, so it follows the plans instead of splitting them from the finder. */}
                <div className="mt-10">
                    <IntelligenceLink language={language} source="agent_pricing" />
                </div>
            </div>
        </div>
    )
}
