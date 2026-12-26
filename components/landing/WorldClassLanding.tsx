import { PROFESSIONAL_NAV_LABEL } from "@/lib/nav/public-nav"
import Link from "next/link"
import { PolicyholderExamples } from "@/components/landing/PolicyholderExamples"
import { HomeCategoryCards } from "./HomeCategoryCards"
import { HomeLearning } from "./HomeLearning"
import { ReadingProof } from "./ReadingProof"
import { ArrowRight } from "lucide-react"
import { localizeHref, authHref } from "@/lib/seo/locale-links"
import type { LandingLocale } from "@/types/landing-content"
import { LossCheckBand } from "@/components/loss-check/LossCheckBand"
import { LandingExperience } from "./LandingExperience"
import { ClientPortfolioDashboardWidget } from "./AgentWidgets"
import { BROKER_RENEWALS } from "@/app/(public)/solutions/agents/faqs"
import { presentationCopy } from "@/lib/i18n/presentation"
import { firstLook } from "@/lib/marketing/first-look"
import { LandingCtaLink } from "@/components/landing/LandingCtaLink"
import { WhyDifferent } from "@/components/landing/WhyDifferent"
import { HowItWorks } from "@/components/landing/grafi/HowItWorks"
import { WhoItIsFor } from "@/components/landing/grafi/WhoItIsFor"
import { PricingPreview } from "@/components/landing/PricingPreview"
import { HomeFaq } from "@/components/landing/HomeFaq"
import { PartnerPerksSection } from "@/components/landing/PartnerPerksSection"
import type { PartnerOfferView } from "@/lib/partner-offers/matching"
import type { PublicPricingPlan } from "@/lib/pricing/public-pricing-content"
import { CTA_REASSURANCE, FINAL_ACTION_HEADING, PRIMARY_ACTION, pick } from "@/lib/marketing/positioning"

interface WorldClassLandingProps {
    locale: LandingLocale
    /** Live partner offers from getPublicPartnerOffers(); empty/omitted ⇒ the
     *  #perks section and its nav link render nothing (honesty rule). */
    partnerOffers?: PartnerOfferView[]
    /** Live policyholder plans from the same catalog /pricing renders, so the
     *  homepage price band can never quote a number the pricing page does not. */
    pricingPlans?: PublicPricingPlan[]
}

/**
 * The homepage: document reading, how it works, audiences, independence,
 * insurance categories, pricing, learning and questions, then one closing action. Whether sign-ups are
 * open is said only on the signup page — never on the public site (owner, 2026-10-08).
 */
export function WorldClassLanding({
    locale,
    partnerOffers = [],
    pricingPlans = [],
}: WorldClassLandingProps) {
    const isGreek = locale === "el"
    // EN context navigates within the /en tree (unmirrored targets stay Greek).
    const l = (href: string) => localizeHref(href, locale)

    const professionalContent = (
        <>
            <section id="solutions" className="mx-auto grid max-w-page items-center gap-8 px-6 py-14 lg:grid-cols-2 lg:gap-16 lg:px-12 lg:py-20">
                <div>
                    <h2 className="text-h2 font-semibold leading-tight tracking-tight">{BROKER_RENEWALS.q[locale]}</h2>
                    <p className="my-6 max-w-[48ch] text-lead leading-relaxed">{BROKER_RENEWALS.a[locale]}</p>
                    <Link href={l("/pricing?audience=agent")} className="pw-primary-button">
                        {firstLook[locale].plans} <ArrowRight aria-hidden size={18} />
                    </Link>
                </div>
                <div className="min-w-0">
                    <ClientPortfolioDashboardWidget isGreek={isGreek} />
                    <p className="mt-4 text-center text-sm">{presentationCopy[locale].professionalSample}</p>
                </div>
            </section>
            <ReadingProof locale={locale} />
            <WhyDifferent locale={locale} />
            <div className="flex flex-wrap justify-center gap-4 px-6 pb-16">
                <Link href={authHref("/auth/signup?role=agent&source=landing_cta", locale)} className="pw-primary-button">
                    {firstLook[locale].agentStart} <ArrowRight aria-hidden size={18} />
                </Link>
                <Link href={l("/intelligence")} className="pw-secondary-button">
                    Insurance Intelligence <ArrowRight aria-hidden size={18} />
                </Link>
                <Link href={l("/solutions/agents")} className="pw-secondary-button">
                    {firstLook[locale].agentLink}
                </Link>
            </div>
        </>
    )

    return (
        <LandingExperience locale={locale} professionalContent={professionalContent}>
            <ReadingProof locale={locale} />
            <WhoItIsFor locale={locale} />
            <WhyDifferent locale={locale} />
            <HowItWorks locale={locale} />
            <LossCheckBand locale={locale} />
            <PricingPreview locale={locale} plans={pricingPlans} />
            <PolicyholderExamples locale={locale} />
            <HomeCategoryCards locale={locale} />
            <PartnerPerksSection offers={partnerOffers} isGreek={isGreek} />
            <HomeLearning locale={locale} />
            <HomeFaq locale={locale} />
            <section className="px-6 pb-24 lg:px-12">
                <div className="relative mx-auto max-w-page overflow-hidden rounded-2xl bg-brand-green px-6 py-16 text-center sm:px-8 lg:py-28">

                    <div className="relative">
                        <h2 className="mb-4 text-h2 leading-tight font-semibold tracking-[-0.03em] text-balance text-white lg:text-h1">
                            {pick(FINAL_ACTION_HEADING, locale)}
                        </h2>
                        <p className="mx-auto mb-10 max-w-[460px] text-lead text-white/80">
                            {pick(CTA_REASSURANCE, locale)}
                        </p>
                        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
                            <LandingCtaLink
                                href={authHref("/auth/signup?role=policyholder&source=landing_cta", locale)}
                                locale={locale}
                                location="final_cta"
                                className="pw-primary-button-inverse pw-btn-lg"
                            >
                                {pick(PRIMARY_ACTION, locale)}
                                <ArrowRight aria-hidden className="h-4 w-4" />
                            </LandingCtaLink>
                            <Link
                                href={l("/solutions/agents")}
                                className="pw-secondary-button-inverse pw-btn-lg"
                            >
                                {PROFESSIONAL_NAV_LABEL[locale]}
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

        </LandingExperience>
    )
}
