"use client"

/**
 * The post-parse "here's what Family unlocks" grid. After a free/Plus user's
 * first policy is parsed, we show the basic summary plus these six locked
 * premium-insight cards. Each card is an honest teaser (clear title + the
 * feature's own value line) — no fake data, no fear — and opens the dual-CTA
 * UpgradeModal for that feature. Family is the tier that unlocks them —
 * every card below is gated `pro`, and the heading is asserted against the
 * gate registry by upgrade-copy-names-the-enforced-tier.test.ts, because this
 * heading once said "Plus" over six Family features, post-signup, beside an
 * upgrade button.
 */

import { useEffect, useState } from "react"
import { BellRing, Building2, FileText, Lock, MessageCircleQuestion, ShieldAlert, Sparkles } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { getUpgradeCopy, type FeatureKey } from "@/lib/monetization"
import { UpgradeModal } from "./UpgradeModal"

const pick = (pair: { el: string; en: string }, language: string) =>
    language === "el" ? pair.el : pair.en

const SECTION = {
    heading: { el: "Διαθέσιμα με το Family", en: "Available with Family" },
    sub: {
        el: "Δείτε τι περιλαμβάνει η πλήρης ανάλυση AI.",
        en: "See what the full AI analysis includes.",
    },
}

const CARDS: { featureKey: FeatureKey; title: { el: string; en: string }; Icon: typeof Sparkles }[] = [
    { featureKey: "full_ai_policy_analysis", title: { el: "Πλήρης AI ανάλυση", en: "Full AI analysis" }, Icon: Sparkles },
    { featureKey: "advanced_gap_detection", title: { el: "Πιθανά κενά κάλυψης", en: "Possible coverage gaps" }, Icon: ShieldAlert },
    { featureKey: "unlimited_ai_questions", title: { el: "Ερωτήσεις στο AI", en: "Ask the AI" }, Icon: MessageCircleQuestion },
    // «Οδηγός προετοιμασίας ζημιάς» was removed too: the claims guide (ClaimsGuidanceCard) renders
    // for every plan, and `claims_preparation_assistant` has no enforcement site (review pass 4).
    // «Ενέργειες πριν την ανανέωση» (reminders) is a PLUS capability and was removed from this
    // Family grid; «Ανάλυση από διαφορετικές ασφαλιστικές» had no implementation behind it
    // (PW-CONTENT-02 reviews). Every card here must require exactly the heading tier.
]

interface PremiumInsightCardsProps {
    /** Deep-link target after checkout (usually the policy the user just added). */
    returnTo?: string
    triggerSource?: string
    className?: string
}

export function PremiumInsightCards({
    returnTo,
    triggerSource = "post_parse_locked_cards",
    className = "",
}: PremiumInsightCardsProps) {
    const { language } = useLanguage()
    const [openFeature, setOpenFeature] = useState<FeatureKey | null>(null)

    useEffect(() => {
        trackJourneyEvent("post_parse_upgrade_prompt_viewed", {
            trigger_source: triggerSource,
            locale: language,
        })
        for (const card of CARDS) {
            trackJourneyEvent("feature_locked_viewed", {
                feature_requested: card.featureKey,
                trigger_source: triggerSource,
                locale: language,
            })
        }
    }, [])

    const openCard = (featureKey: FeatureKey) => {
        trackJourneyEvent("locked_feature_clicked", {
            feature_requested: featureKey,
            trigger_source: triggerSource,
            locale: language,
        })
        setOpenFeature(featureKey)
    }

    return (
        /* `id` is the money path's only stable hook.
         *
         * This grid IS the free→paid conversion surface — the page's one
         * advertising slot. `money-path.spec.ts` locates it by `#premium-insights`,
         * and when the GOAL 2 restructure moved the cards into the plan slot the id
         * was dropped with the old wrapper. The spec went red on 2026-08-23 and
         * nobody noticed for five days, because Playwright is not in CI: the gate
         * checks code, journeys check the product, and the journey check was down
         * on the path that takes money.
         *
         * So the hook lives on the COMPONENT now, not on whatever container
         * happens to hold it this week. Move the cards again and the test follows
         * them. */
        <div id="premium-insights" className={className}>
            <div className="mb-3">
                <h3 className="flex items-center gap-2 text-body font-semibold text-foreground">
                    <Lock className="h-4 w-4 text-primary dark:text-mint" />
                    {pick(SECTION.heading, language)}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">{pick(SECTION.sub, language)}</p>
            </div>

            {/* Rows, not three boxed cards inside a boxed card inside the section. */}
            <ul className="divide-y divide-border">
                {CARDS.map((card) => {
                    const copy = getUpgradeCopy(card.featureKey, language)
                    const { Icon } = card
                    return (
                        <li key={card.featureKey}>
                            <button
                                type="button"
                                onClick={() => openCard(card.featureKey)}
                                className="group flex min-h-11 w-full items-start gap-3 py-3 text-left"
                            >
                                <span className="pw-card-chip" aria-hidden="true">
                                    <Icon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold text-foreground">{pick(card.title, language)}</span>
                                    <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">{copy.body}</span>
                                    <span className="mt-1 block text-caption font-semibold text-primary group-hover:underline dark:text-mint">{copy.primaryCta}</span>
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ul>

            {openFeature && (
                <UpgradeModal
                    isOpen={openFeature !== null}
                    onClose={() => setOpenFeature(null)}
                    featureKey={openFeature}
                    returnTo={returnTo}
                    triggerSource={triggerSource}
                />
            )}
        </div>
    )
}
