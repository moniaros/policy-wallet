import { presentationCopy } from "@/lib/i18n/presentation"
import { CANCEL_ANYTIME } from "@/lib/marketing/cancellation-statement"
import React from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { localizeHref } from "@/lib/seo/locale-links"
import { LossCheckBand } from "@/components/loss-check/LossCheckBand"
import type { LossEvent } from "@/lib/risk/policy-facts"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"
import { FREE_PLAN_LIMIT } from "@/lib/marketing/limit-statement"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"

/**
 * Names and prices come from the same defaults that seed the live catalog,
 * so this band cannot spell a plan name or price the pricing page does not.
 * Residual risk, accepted: an /admin/plans price edit updates /pricing (live
 * catalog) but not this baseline — if prices ever diverge, this is why.
 */
const FUNNEL_PLANS = (() => {
    const starter = DEFAULT_PLAN_FACTS.find((p) => p.id === "ph-plus")
    const plus = DEFAULT_PLAN_FACTS.find((p) => p.id === "ph-pro")
    return starter && plus ? { starter, plus } : null
})()

const AGENT_FUNNEL_PLANS = (() => {
    const starter = DEFAULT_PLAN_FACTS.find((p) => p.id === "agent-starter")
    const pro = DEFAULT_PLAN_FACTS.find((p) => p.id === "agent-pro")
    return starter && pro ? { starter, pro } : null
})()

interface LoBPageShellProps {
    children: React.ReactNode
    /**
     * Locale comes in as a prop rather than from the language CONTEXT, which is
     * what lets this be a Server Component: a server component cannot read React
     * context. PublicHeader/PublicMegaFooter already worked this way.
     */
    locale: "el" | "en"
    /**
     * Retained for call-site compatibility; active-state is now derived from
     * the pathname inside PublicHeader, so this is no longer read.
     */
    activeNav?: "product" | "company" | "pricing" | "none"
    /**
     * Which plans the closing pricing band quotes. The agents page must not
     * end on €4.99/€8.99 — an agent would read the B2C prices as theirs.
     */
    audience?: "policyholder" | "agent"
    /** The loss this page is about: adds the way into the public loss test, opened on it. */
    lossEvent?: LossEvent
}

/**
 * Shared shell for public marketing pages: the canonical PublicHeader, a
 * `<main>` landmark (skip-link target), a pricing funnel band, and the shared
 * footer. The header/nav/mobile-menu now live in PublicHeader so every public
 * page renders identical chrome.
 */
export function LoBPageShell({ children, locale, audience = "policyholder", lossEvent }: LoBPageShellProps) {
    const isGreek = locale === "el"
    const t = (el: string, en: string) => (isGreek ? el : en)
    const l = (href: string) => localizeHref(href, locale)
    const isAgentAudience = audience === "agent"

    return (
        <div className={`min-h-screen bg-white text-neutral-900 selection:bg-brand-green/20 selection:text-neutral-900 dark:bg-slate-950 dark:text-white`}>
            <PublicHeader locale={locale} audience={audience} />

            <main id={SKIP_LINK_TARGET_ID} tabIndex={-1} className="pt-28 lg:pt-36">
                {children}
                {lossEvent && <LossCheckBand locale={locale} event={lossEvent} heading="p" />}

                {/* Pricing funnel — every LoB page routes to /pricing from the body, not only the nav */}
                {/* data-shell: the same closing band on every branch page, like the
                    footer — excluded from the duplicate-block metrics (PW-CONTENT-02,
                    M-X1; the decision and both counts are in RESULT.md). */}
                <section data-shell className="border-t border-neutral-200 bg-white px-6 py-16 text-center lg:px-12 dark:border-slate-800 dark:bg-slate-950">
                    <div className="mx-auto max-w-[760px]">
                        {/* A <p>, not an h2: this band repeats on all 16 branch pages,
                            and as a heading it gave every one the same outline entry
                            (SEO review 2026-10 B2). */}
                        <p className="mb-4 text-h2 font-medium leading-[1.15] tracking-[-0.03em] text-neutral-900 lg:text-h1 dark:text-white">
                            {isAgentAudience
                                ? presentationCopy[locale].agentClosing
                                : t(`${FREE_PLAN_LIMIT.el}. Αναβάθμιση όποτε τη χρειαστείτε.`, `${FREE_PLAN_LIMIT.en}. Upgrade whenever you need it.`)}
                        </p>
                        <p className="mb-8 text-body-lg leading-relaxed text-neutral-600 dark:text-slate-400">
                            {isAgentAudience
                                ? AGENT_FUNNEL_PLANS
                                    ? t(
                                          `${AGENT_FUNNEL_PLANS.starter.displayName} ${formatPlanPrice(AGENT_FUNNEL_PLANS.starter.monthlyEur, "el")}/μήνα, ${AGENT_FUNNEL_PLANS.pro.displayName} ${formatPlanPrice(AGENT_FUNNEL_PLANS.pro.monthlyEur, "el")}/μήνα για ομάδες.`,
                                          `${AGENT_FUNNEL_PLANS.starter.displayName} at ${formatPlanPrice(AGENT_FUNNEL_PLANS.starter.monthlyEur, "en")}/month, ${AGENT_FUNNEL_PLANS.pro.displayName} at ${formatPlanPrice(AGENT_FUNNEL_PLANS.pro.monthlyEur, "en")}/month for teams.`
                                      )
                                    : t("Δείτε όλα τα πλάνα στη σελίδα τιμών.", "See every plan on the pricing page.")
                                : FUNNEL_PLANS
                                  ? t(
                                        `${FUNNEL_PLANS.starter.displayName} ${formatPlanPrice(FUNNEL_PLANS.starter.monthlyEur, "el")}/μήνα, ${FUNNEL_PLANS.plus.displayName} ${formatPlanPrice(FUNNEL_PLANS.plus.monthlyEur, "el")}/μήνα, ανάλογα με το πλάνο. ${CANCEL_ANYTIME.el}.`,
                                        `${FUNNEL_PLANS.starter.displayName} at ${formatPlanPrice(FUNNEL_PLANS.starter.monthlyEur, "en")}/month, ${FUNNEL_PLANS.plus.displayName} at ${formatPlanPrice(FUNNEL_PLANS.plus.monthlyEur, "en")}/month, depending on your plan. ${CANCEL_ANYTIME.en}.`
                                    )
                                  : t("Δείτε όλα τα πλάνα στη σελίδα τιμών.", "See every plan on the pricing page.")}
                        </p>
                        <Link
                            href={l(isAgentAudience ? "/pricing?audience=agent" : "/pricing")}
                            className="pw-secondary-button pw-btn-lg"
                        >
                            {t("Δείτε τις τιμές", "See pricing")}
                            <ArrowRight className="h-4 w-4" />
                        </Link>
                    </div>
                </section>
            </main>

            <PublicMegaFooter locale={locale} audience={audience} />
        </div>
    )
}
