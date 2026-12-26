"use client"

import { CANCEL_ANYTIME } from "@/lib/marketing/cancellation-statement"
import { presentationCopy } from "@/lib/i18n/presentation"
import "@/components/landing/product-stage.css"
import React, { useEffect, useState } from "react"
import Link from "next/link"
import { PlanTable } from "@/app/(protected)/admin/plans/PlanTable"
import { loadPlanManagement } from "./admin-panel"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { activePromotions, formatPromotionEnd } from "@/lib/pricing/promotions"
import type { StripeMode } from "@/lib/pricing/stripe-mode"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeHref, authHref } from "@/lib/seo/locale-links"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PlanFinder } from "@/components/pricing/PlanFinder"
import { IntelligenceLink } from "@/components/intelligence/IntelligenceLink"
import { PricingCard } from "@/components/pricing/PricingCard"
import { FeatureComparison } from "@/components/pricing/FeatureComparison"
import { PricingFAQ } from "@/components/pricing/PricingFAQ"
import {
    BillingPeriod,
    PricingAudience,
    PublicPricingAudienceContent,
    PublicPricingPlan,
    publicPricingContent,
} from "@/lib/pricing/public-pricing-content"
import { CreditCard, Lock, Shield } from "lucide-react"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { PartnerPerksSection } from "@/components/landing/PartnerPerksSection"
import type { PartnerOfferView } from "@/lib/partner-offers/matching"

export default function PricingPage({
    // Server pages pass the catalog-built content (live admin-managed prices);
    // the static template is only the fallback for stray direct renders.
    pricingContent = publicPricingContent,
    stripeMode = "unconfigured",
    partnerOffers = [],
}: {
    pricingContent?: Record<PricingAudience, PublicPricingAudienceContent>
    /**
     * Which Stripe mode the deployment charges in, resolved on the server.
     * Defaults to "unconfigured" so a caller that forgets it advertises
     * nothing — the safe direction.
     */
    stripeMode?: StripeMode
    partnerOffers?: PartnerOfferView[]
}) {
    const router = useRouter()
    const [session, setSession] = useState<any>(null)
    const userId = session?.user?.id
    const [management, setManagement] = useState<Awaited<ReturnType<typeof loadPlanManagement>>>(null)
    const adminTable = userId && management?.userId === userId ? management?.plans : null
    useEffect(() => {
        if (!userId) return
        let current = true
        loadPlanManagement().then(result => {
            if (current) setManagement(result)
        }).catch(() => { /* The public pricing page remains usable if the admin panel fails. */ })
        return () => { current = false }
    }, [userId])
    const { language, setLanguage } = useLanguage()
    const [audience, setAudience] = useState<PricingAudience>("policyholder")
    const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>("monthly")
    const [loadingPlanKey, setLoadingPlanKey] = useState<string | null>(null)

    // Both audiences render server-side (inactive panels carry `hidden`), so
    // the per-audience content is read inline where each panel renders.
    const AUDIENCES: readonly PricingAudience[] = ["policyholder", "agent"]
    // EN context navigates within the /en tree (unmirrored targets stay Greek).
    const l = (href: string) => localizeHref(href, language)

    const labels = {
        manage: { el: "Διαχείριση πλάνων", en: "Manage plans" },
        allPlans: { el: "Άνοιγμα διαχείρισης", en: "Open admin page" },
        edit: { el: "Επεξεργασία", en: "Edit" },
        unavailable: { el: "Δεν υπάρχουν διαθέσιμα πλάνα αυτήν τη στιγμή.", en: "No plans are available right now." },
        promoOffer: {
            el: "για {months} μήνες με τον κωδικό",
            en: "for {months} months with code",
        },
        promoNewOnly: {
            el: "Για νέες συνδρομές, έως τις",
            en: "New subscriptions only, until",
        },
        promoAnyone: {
            el: "Έως τις",
            en: "Until",
        },
        promoEnterAtCheckout: {
            el: "Τον καταχωρείτε στο ταμείο.",
            en: "Enter it at checkout.",
        },
        checkoutFailed: {
            el: "Δεν ήταν δυνατή η έναρξη της πληρωμής. Δοκιμάστε ξανά.",
            en: "We couldn't start the checkout. Please try again.",
        },
        heading: {
            el: "Διαλέξτε το πλάνο που σας ταιριάζει",
            en: "Pick the plan that fits you",
        },
        // Leads with the decode: a price-shopper should read WHAT they are
        // buying before HOW the meter works, otherwise the page reads as a
        // storage quota ladder rather than the category.
        subtitle: { el: presentationCopy.el.pricingIntro, en: presentationCopy.en.pricingIntro },
        audiencePolicyholder: {
            el: "Ιδιώτες",
            en: "Individuals",
        },
        audienceAgent: {
            el: "Ασφαλιστές & γραφεία",
            en: "Agents & agencies",
        },
        audienceGroup: {
            el: "Για ποιον είναι",
            en: "Who this is for",
        },
        billingGroup: {
            el: "Συχνότητα χρέωσης",
            en: "Billing period",
        },
        monthly: {
            el: "Μηνιαία χρέωση",
            en: "Monthly billing",
        },
        annual: {
            el: "Ετήσια χρέωση",
            en: "Yearly billing",
        },
        cancelAnytime: {
            el: CANCEL_ANYTIME.el,
            en: CANCEL_ANYTIME.en,
        },
        noHiddenFees: {
            el: "Καμία κρυφή χρέωση",
            en: "No hidden charges",
        },
        secure: {
            el: "Ασφαλής πληρωμή μέσω Stripe",
            en: "Secure payment through Stripe",
        },
        signin: { el: "Σύνδεση", en: "Log in" },
        startFree: { el: "Ξεκινήστε δωρεάν", en: "Start for free" },
        startPlan: { el: "Ξεκινήστε με {plan}", en: "Start with {plan}" },
        viewAccount: { el: "Διαχείριση λογαριασμού", en: "Manage account" },
        choosePlan: { el: "Επιλογή {plan}", en: "Choose {plan}" },
        contactSales: { el: "Ρωτήστε για τα πλάνα", en: "Contact sales" },
    } as const

    // supabase-js is ~47 KB gzip and is only needed to resolve the session-aware
    // CTA *after* mount — the server already renders the anonymous CTA, since
    // `session` starts as null. Importing it lazily therefore keeps this page's
    // behaviour identical while dropping the SDK out of its first-load JS.
    useEffect(() => {
        let cancelled = false
        let unsubscribe: (() => void) | undefined

        import("@/lib/supabase/client").then(({ createClient }) => {
            if (cancelled) return
            const supabase = createClient()
            supabase.auth.getSession().then(({ data: { session } }) => {
                if (!cancelled) setSession(session)
            })
            const {
                data: { subscription },
            } = supabase.auth.onAuthStateChange((_event, authSession) => {
                if (!cancelled) setSession(authSession)
            })
            unsubscribe = () => subscription.unsubscribe()
        })

        return () => {
            cancelled = true
            unsubscribe?.()
        }
    }, [])

    useEffect(() => {
        if (typeof window === "undefined") return
        const params = new URLSearchParams(window.location.search)
        const requestedAudience = params.get("audience")
        if (requestedAudience === "agent") {
            setAudience("agent")
        }
        // A public return parameter cannot verify a sale. Completion belongs to billing.
    }, [])

    const getPlanActionLabel = (plan: PublicPricingPlan) => {
        if (plan.isContactPlan) return labels.contactSales
        // Three cards that all said «Ξεκινήστε» were three identical links to a
        // screen reader, and said nothing about what each one starts.
        const named = (label: { el: string; en: string }) => ({
            el: label.el.replace("{plan}", plan.name.el),
            en: label.en.replace("{plan}", plan.name.en),
        })
        if (!session) return plan.pricing.monthly.value === 0 ? labels.startFree : named(labels.startPlan)
        if (!plan.checkoutPlanId) return labels.viewAccount
        return named(labels.choosePlan)
    }

    const handleSelectPlan = async (plan: PublicPricingPlan) => {
        if (plan.isContactPlan) {
            router.push(l("/contact"))
            return
        }

        if (!session) {
            const role = audience === "agent" ? "agent" : "policyholder"
            const planParam = plan.checkoutPlanId ?? plan.key
            router.push(
                authHref(`/auth/signup?role=${role}&plan=${encodeURIComponent(planParam)}&billing=${billingPeriod}`, language)
            )
            return
        }

        if (!plan.checkoutPlanId) {
            router.push("/account")
            return
        }

        trackJourneyEvent("upgrade_started", {
            tier: plan.key,
            source: `public_pricing_${audience}_${billingPeriod}`,
        })

        setLoadingPlanKey(plan.key)
        try {
            const response = await fetch("/api/v1/billing/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ planId: plan.checkoutPlanId, billingPeriod }),
            })

            const payload = await response.json()
            // The door's refusal on a deployment that takes no payments. A
            // signed-in card never offers the button in that state (it reads
            // checkoutUnavailableReason), so this is the race where the
            // deployment changed under an open tab: say what the card says,
            // never «try again» (journeys audit 2026-11-25, A2).
            if (payload?.error?.code === "SUBSCRIPTION_EXISTS") {
                router.push(audience === "agent" ? "/agent/pricing" : "/account/plan")
                return
            }
            if (isCheckoutUnavailable(payload)) {
                toast.error(checkoutUnavailableSentence(plan.checkoutUnavailableReason, language))
                return
            }
            const checkoutUrl = payload?.data?.checkout_url as string | undefined

            if (!response.ok || !checkoutUrl) {
                throw new Error(payload?.error?.message || "Checkout initialization failed")
            }

            window.location.href = checkoutUrl
        } catch (error) {
            // The spinner used to just stop with no explanation, so a failed
            // checkout looked identical to a slow one and users re-clicked.
            console.error("Failed to create checkout session:", error)
            toast.error(labels.checkoutFailed[language])
        } finally {
            setLoadingPlanKey(null)
        }
    }

    return (
        <div className="min-h-screen bg-white text-[#0F172A] selection:bg-[#29685B]/20 selection:text-[#0F172A] dark:bg-slate-950 dark:text-white">
            <PublicHeader audience={audience} locale={language} ctaSource="public_pricing_nav" />

            <main id="main-content" tabIndex={-1}>
            <section className="px-4 pb-5 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-7xl text-center">
                    {adminTable && (
                        <details className="mb-6 rounded-xl border border-primary/30 bg-primary-soft p-4 text-left text-sm dark:bg-slate-900">
                            <summary className="cursor-pointer font-semibold text-primary">{labels.manage[language]}</summary>
                            <div className="mt-4"><PlanTable plans={adminTable} /></div>
                            <Link prefetch={false} href="/admin/plans" className="mt-3 inline-block font-medium underline">
                                {labels.allPlans[language]}
                            </Link>
                        </details>
                    )}
                    <h1 className="mb-4 text-h1 font-semibold leading-[1.05] tracking-[-0.03em] text-[#0F172A] lg:text-display dark:text-white">
                        {labels.heading[language]}
                    </h1>
                    <p className="sr-only">{labels.subtitle[language]}</p>

                    {/* Which one is chosen was carried by background colour and
                        nothing else, so a screen reader heard two plain buttons
                        and no state — WCAG 2.1 SC 4.1.2 — on the page where
                        money is decided, and this toggle swaps the entire body
                        of the page beneath it. `aria-pressed` states it, and the
                        group names what is being chosen. */}
                    <div className="mb-5 flex justify-center">
                        <div
                            role="group"
                            aria-label={labels.audienceGroup[language]}
                            className="pw-pricing-selector"
                        >
                            <button
                                type="button"
                                aria-pressed={audience === "policyholder"}
                                onClick={() => setAudience("policyholder")}
                                className={`inline-flex min-h-11 items-center rounded-full px-5 text-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#29685B] dark:focus-visible:outline-[#A7F3D0] ${
                                    audience === "policyholder"
                                        ? "text-white"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                                }`}
                            >
                                {labels.audiencePolicyholder[language]}
                            </button>
                            <button
                                type="button"
                                aria-pressed={audience === "agent"}
                                onClick={() => setAudience("agent")}
                                className={`inline-flex min-h-11 items-center rounded-full px-5 text-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#29685B] dark:focus-visible:outline-[#A7F3D0] ${
                                    audience === "agent"
                                        ? "text-white"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                                }`}
                            >
                                {labels.audienceAgent[language]}
                            </button>
                        </div>
                    </div>

                    {/* BOTH audiences render server-side (inactive one hidden)
                        so agent plans, comparison and FAQs are visible to
                        crawlers and non-JS extractors — previously the agent
                        tier existed only after client-side interaction. */}
                    {AUDIENCES.map((aud) => (
                        <div key={aud} hidden={audience !== aud}>
                            {aud === "agent" && <IntelligenceLink language={language} source="public_pricing" />}
                            <h2 className="sr-only text-h3 font-semibold tracking-tight text-[#0F172A] dark:text-white">{pricingContent[aud].heading[language]}</h2>
                            <p className="mx-auto mb-6 max-w-3xl text-body leading-relaxed text-[#475569] dark:text-slate-300">
                                {pricingContent[aud].subtitle[language]}
                            </p>

                            {/* Promotions are audience-scoped because the
                                checkout is: lib/billing.ts sets
                                allow_promotion_codes only for agent plans, so
                                showing a code on the consumer tab would be a
                                promise the checkout page cannot keep — there
                                is no field to type it into. The end date is
                                derived from the same object Stripe was
                                configured from, so the banner disappears on
                                its own rather than outliving the code. */}
                            {pricingContent[aud].plans.some(p => p.checkoutPlanId) && aud === "agent" &&
                                activePromotions("agent", stripeMode).map((promo) => (
                                    <div
                                        key={promo.code}
                                        className="mx-auto mb-6 max-w-2xl rounded-2xl border border-[#29685B]/30 bg-[#29685B]/5 px-5 py-4 dark:border-[#A7F3D0]/25 dark:bg-[#A7F3D0]/5"
                                    >
                                        <p className="text-body text-[#0F172A] dark:text-white">
                                            <span className="font-semibold">−{promo.percentOff}%</span>{" "}
                                            {labels.promoOffer[language].replace(
                                                "{months}",
                                                String(promo.durationMonths)
                                            )}{" "}
                                            <code className="rounded bg-white px-2 py-0.5 font-mono text-caption font-semibold tracking-wide text-[#29685B] dark:bg-slate-900 dark:text-brand-accent">
                                                {promo.code}
                                            </code>
                                        </p>
                                        <p className="mt-1 text-caption text-[#475569] dark:text-slate-400">
                                            {promo.newSubscribersOnly
                                                ? labels.promoNewOnly[language]
                                                : labels.promoAnyone[language]}{" "}
                                            {formatPromotionEnd(promo, language === "el" ? "el" : "en")}
                                            {". "}
                                            {labels.promoEnterAtCheckout[language]}
                                        </p>
                                    </div>
                                ))}
                        </div>
                    ))}

                    {/* Same defect as the audience toggle, and worse here: the
                        only cue that €79 is a yearly figure rather than a
                        tenfold monthly increase was which pill happened to be
                        green. */}
                    <div className="mb-5 flex justify-center">
                        <div
                            role="group"
                            aria-label={labels.billingGroup[language]}
                            className="pw-pricing-selector"
                        >
                            <button
                                type="button"
                                aria-pressed={billingPeriod === "monthly"}
                                onClick={() => setBillingPeriod("monthly")}
                                className={`inline-flex min-h-11 items-center rounded-full px-6 text-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#29685B] dark:focus-visible:outline-[#A7F3D0] ${
                                    billingPeriod === "monthly"
                                        ? "text-white"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                                }`}
                            >
                                {labels.monthly[language]}
                            </button>
                            <button
                                type="button"
                                aria-pressed={billingPeriod === "annual"}
                                onClick={() => setBillingPeriod("annual")}
                                className={`relative inline-flex min-h-11 items-center rounded-full px-6 text-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#29685B] dark:focus-visible:outline-[#A7F3D0] ${
                                    billingPeriod === "annual"
                                        ? "text-white"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                                }`}
                            >
                                {labels.annual[language]}
                                {/* No «Έκπτωση» chip here: whether annual is cheaper depends on the live plan rows,
                                    so each card states its own computed saving (or none). */}
                            </button>
                        </div>
                    </div>


                </div>
            </section>

            {AUDIENCES.map((aud) => (
                <section key={aud} hidden={audience !== aud} className="px-4 pb-20 sm:px-6 lg:px-8">
                    <div className="mx-auto max-w-7xl">
                        {!pricingContent[aud].plans.length && <p className="text-center">{labels.unavailable[language]}</p>}
                        <div className={`grid grid-cols-1 gap-8 ${pricingContent[aud].plans.length === 4 ? "md:grid-cols-2 xl:grid-cols-4" :
                            pricingContent[aud].plans.length === 3 ? "md:grid-cols-3" :
                            pricingContent[aud].plans.length === 2 ? "mx-auto max-w-4xl md:grid-cols-2" : "mx-auto max-w-md"}`}>
                            {pricingContent[aud].plans.map((plan) => (
                                <div key={plan.key} id={"plan-" + plan.key} tabIndex={-1}
                                    className="flex min-w-0 scroll-mt-28 flex-col gap-3 rounded-3xl target:ring-2 target:ring-primary target:ring-offset-4">
                                    {adminTable && <Link prefetch={false} className="mb-2 self-center text-sm font-medium text-primary underline"
                                        href={`/admin/plans/${plan.checkoutPlanId ?? (plan.key === "free" ? "ph-free" : plan.key)}`}>
                                        {labels.edit[language]} · {plan.name[language]}
                                    </Link>}
                                    <PricingCard
                                        plan={plan}
                                        allowFreeSignup={!session}
                                        language={language}
                                        billingPeriod={billingPeriod}
                                        actionLabel={getPlanActionLabel(plan)}
                                        isLoading={loadingPlanKey === plan.key}
                                        onSelectPlan={handleSelectPlan}
                                    />
                                </div>
                            ))}
                        </div>
                        {/* After the cards: on a phone the form pushed every price off the first screen. */}
                        <div className="mt-10">
                            <PlanFinder audience={aud} plans={pricingContent[aud].plans} language={language}
                                period={billingPeriod} onPeriod={setBillingPeriod} plansAbove />
                        </div>
                    </div>
                </section>
            ))}

            {!pricingContent[audience].plans.some(plan => plan.checkoutUnavailableReason) && (
                    <div className="mb-10 px-6 flex flex-wrap items-center justify-center gap-6 text-body text-[#475569] dark:text-slate-400">
                        <div className="flex items-center gap-2">
                            <Shield className="h-5 w-5 shrink-0 text-[#29685B] dark:text-brand-accent" />
                            <span>{labels.secure[language]}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <CreditCard className="h-5 w-5 shrink-0 text-[#29685B] dark:text-brand-accent" />
                            <span>{labels.noHiddenFees[language]}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Lock className="h-5 w-5 shrink-0 text-[#29685B] dark:text-brand-accent" />
                            <span>{labels.cancelAnytime[language]}</span>
                        </div>
                    </div>
            )}
            {/* Partner benefits — renders only with live partners (honesty rule). */}
            <PartnerPerksSection offers={partnerOffers} isGreek={language === "el"} id="partner-perks" />

            {AUDIENCES.map((aud) => (
                <section key={aud} hidden={audience !== aud || !pricingContent[aud].plans.length} className="bg-white px-4 py-20 dark:bg-slate-900/50 sm:px-6 lg:px-8">
                    <div className="mx-auto max-w-6xl">
                        <h2 className="mb-12 text-center text-h2 font-semibold tracking-[-0.03em] text-[#0F172A] lg:text-h1 dark:text-white">
                            {pricingContent[aud].comparisonTitle[language]}
                        </h2>
                        <FeatureComparison language={language} plans={pricingContent[aud].plans} rows={pricingContent[aud].comparisonRows} />
                    </div>
                </section>
            ))}

            {AUDIENCES.map((aud) => (
                <section
                    key={aud}
                    hidden={audience !== aud}
                    id={aud === "policyholder" ? "pricing-faq" : "pricing-faq-agent"}
                    className="scroll-mt-32 px-4 py-20 sm:px-6 lg:scroll-mt-40 lg:px-8"
                >
                    <div className="mx-auto max-w-6xl">
                        <h2 className="mb-12 text-center text-h2 font-semibold tracking-[-0.03em] text-[#0F172A] lg:text-h1 dark:text-white">
                            {pricingContent[aud].faqTitle[language]}
                        </h2>
                        <PricingFAQ language={language} items={pricingContent[aud].faqItems} idPrefix={`pricing-faq-${aud}`} />
                    </div>
                </section>
            ))}
            </main>

            <PublicMegaFooter locale={language} />
        </div>
    )
}
