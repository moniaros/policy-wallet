/**
 * Builds the public pricing view from the admin-managed plan catalog.
 *
 * lib/pricing/public-pricing-content.ts is the bilingual TEMPLATE (prose,
 * feature bullets, FAQ — reviewable in git); the € amounts on the cards are
 * populated here from CatalogPlan rows so an /admin/plans price edit reaches
 * the public page, its JSON-LD, /for-agents, and /agent/pricing without a
 * deploy. Plans whose catalog row is not public are dropped from the view.
 *
 * Savings copy: while a plan's catalog prices equal the template defaults the
 * template's hand-written savings prose is kept verbatim; once an admin
 * changes a price the savings are recomputed as "~€N" so the claim can never
 * go stale.
 */

import { planFit } from "@/lib/pricing/plan-fit"
import { preventionHubEnabled } from "@/lib/prevention/flag"
import { planClaim, UNSTATED, type ClaimKey } from "@/lib/marketing/plan-claims"
import { BASIC_REMINDER_LABEL, LADDER_LABEL } from "@/lib/renewals/reminder-copy"
import { CHECKOUT_UNAVAILABLE_COPY } from "@/lib/pricing/checkout-unavailable-copy"
import { FREE_UP_TO } from "@/lib/marketing/limit-statement"
import type { CatalogPlan } from "@/lib/pricing/plan-catalog"
import { annualSavingsLabel } from "@/lib/pricing/annual-savings"
import { publicCheckoutAvailability, type CheckoutAvailability } from "@/lib/pricing/stripe-mode"
import {
    publicPricingContent,
    type LocalizedText,
    type PricingAudience,
    type PublicPricingAudienceContent,
    type PublicPricingPlan,
} from "@/lib/pricing/public-pricing-content"

/** "€7.99" / "€29" — integers render without decimals, like the hand-written copy. */
export function formatEur(value: number): string {
    return `€${Number.isInteger(value) ? value : value.toFixed(2)}`
}

/** Template plans without a checkoutPlanId still map to a catalog row. */
const PLAN_ID_BY_TEMPLATE_KEY: Record<string, string> = {
    free: "ph-free",
    "agent-free": "agent-free",
}

function computedSavings(cat: CatalogPlan): LocalizedText | null {
    return annualSavingsLabel(cat.monthlyEur, cat.effectiveAnnualEur)
}

/**
 * A plan is offered for sale only if this deployment can complete the sale.
 *
 * Free and «contact us» plans are unaffected: neither takes a payment, so
 * neither can promise one it cannot keep. For a paid plan the price still
 * renders — the price is true — and only the offer to buy is withdrawn.
 */
function withCheckoutAvailability(
    plan: PublicPricingPlan,
    checkout: CheckoutAvailability
): PublicPricingPlan {
    const takesPayment = Boolean(plan.checkoutPlanId) && !plan.isContactPlan
    if (!takesPayment || checkout.available || !checkout.reason) return plan
    return { ...plan, checkoutUnavailableReason: checkout.reason }
}

function countLabel(key: ClaimKey, n: number | null): LocalizedText {
    const unit = (one: string, many: string) => n === 1 ? one : many
    if (key === "policies") return n === null
        ? { el: "ασφαλιστήρια χωρίς αριθμητικό όριο", en: "Policies with no fixed count limit" }
        : { el: `Έως ${n} ${unit("ασφαλιστήριο", "ασφαλιστήρια")}`, en: `Up to ${n} ${unit("policy", "policies")}` }
    if (key === "agent.clients") return n === null
        ? { el: "Απεριόριστοι πελάτες", en: "Unlimited clients" }
        : { el: `${n} ${unit("πελάτης", "πελάτες")}`, en: `${n} ${unit("client", "clients")}` }
    if (key === "agent.analysesPerMonth") return n === null
        ? { el: "Αναλύσεις AI με βάση τη διαθέσιμη χρήση", en: "AI analyses subject to usage limits" }
        : { el: `${n} ${unit("ανάλυση", "αναλύσεις")} τον μήνα`, en: `${n} ${unit("analysis", "analyses")} a month` }
    if (key === "agent.bulkImportRows") return n === null
        ? { el: "Μαζική εισαγωγή χωρίς όριο", en: "Unlimited client import" }
        : { el: `Εισαγωγή έως ${n} ${unit("γραμμή", "γραμμές")}`, en: `Bulk import up to ${n} ${unit("row", "rows")}` }
    if (key === "agent.questionnaireTemplates") return n === null
        ? { el: "Απεριόριστα πρότυπα ερωτηματολογίων", en: "Unlimited questionnaire templates" }
        : { el: `${n} ${unit("πρότυπο", "πρότυπα")} ερωτηματολογίων`, en: `${n} questionnaire ${unit("template", "templates")}` }
    return n === null
        ? { el: "Απεριόριστη ομάδα", en: "Unlimited team members" }
        : { el: `${n} ${unit("μέλος", "μέλη")} ομάδας`, en: `${n} team ${unit("member", "members")}` }
}

function comparisonValue(key: ClaimKey, cat: CatalogPlan) {
    const value = planClaim(key, cat.tierKey, cat.entitlements)
    if (typeof value === "boolean") return value
    if (value === UNSTATED || (key === "agent.analysesPerMonth" && value === null)) return "—"
    if (key === "agent.questionnaireTemplates") return value !== 0
    if (value === null) {
        if (key === "agent.clients") return { el: "Απεριόριστοι", en: "Unlimited" }
        if (key === "agent.bulkImportRows") return { el: "Απεριόριστες", en: "Unlimited" }
        return { el: "Απεριόριστα", en: "Unlimited" }
    }
    if (key === "agent.bulkImportRows") return {
        el: `${value} ${value === 1 ? "γραμμή" : "γραμμές"}`,
        en: `${value} ${value === 1 ? "row" : "rows"}`,
    }
    return String(value)
}

function buildPlan(plan: PublicPricingPlan, cat: CatalogPlan): PublicPricingPlan {
    const features = plan.features.flatMap(feature => {
        if (!feature.claim) return [feature]
        // The schedule can change independently of the tier name in /admin/plans.
        if (feature.claim === "renewalEmail30" || feature.claim === "renewalLadder") {
            const full = planClaim("renewalLadder", cat.tierKey, cat.entitlements) === true
            return [full
                ? { ...feature, claim: "renewalLadder" as const, label: LADDER_LABEL, included: true }
                : { ...feature, claim: "renewalEmail30" as const, label: BASIC_REMINDER_LABEL, included: true }]
        }
        const value = planClaim(feature.claim, cat.tierKey, cat.entitlements)
        if (value === UNSTATED) return []
        if (typeof value === "boolean") return [{ ...feature, included: value }]
        if (value === planClaim(feature.claim, cat.tierKey)) return [feature]
        if (value === 0) return []
        return [{ ...feature, label: countLabel(feature.claim, value), included: true }]
    })
    const name = cat.displayName.trim()
    const monthlyUnchanged = plan.pricing.monthly.value === cat.monthlyEur
    const monthly = { ...plan.pricing.monthly, value: cat.monthlyEur }

    let annual = plan.pricing.annual
    if (annual) {
        const annualUnchanged = annual.value === cat.effectiveAnnualEur
        // Computed from the LIVE prices only. When annual is no cheaper there is no saving to state, and
        // the template's default-derived label must not stand in for it (review pass 11, C1).
        const savings = monthlyUnchanged && annualUnchanged ? annual.savings : computedSavings(cat)
        annual = { ...annual, value: cat.effectiveAnnualEur, savings }
    }

    return {
        ...plan,
        ...("policies" in cat.entitlements ? { policyLimit: cat.entitlements.policies } : {}),
        fit: planFit(cat.tierKey, cat.entitlements),
        name: name && name !== plan.name.en ? { el: name, en: name } : plan.name,
        features,
        ...(cat.trialDays > 0 ? { trialDays: cat.trialDays } : {}),
        pricing: { monthly, ...(annual ? { annual } : {}) },
    }
}

/**
 * `checkout` DEFAULTS to the real answer for this deployment rather than being
 * a required parameter, and that is the safe direction here: the correct value
 * is a property of the deployment, not of the call site, so every page that
 * forgets to pass it still gets the gate. (The opposite choice in
 * `isPolicyVisibleToAgent` is right for the opposite reason — there the correct
 * value differs per call site, so a default would silently permit a leak.)
 * The parameter exists so tests can state a mode instead of setting env.
 */
export function buildPublicPricingContent(
    catalog: CatalogPlan[],
    checkout: CheckoutAvailability = publicCheckoutAvailability()
): Record<PricingAudience, PublicPricingAudienceContent> {
    const byId = new Map(catalog.map((p) => [p.id, p]))
    const build = (audience: PricingAudience): PublicPricingAudienceContent => {
        const template = publicPricingContent[audience]
        // A missing individual row must not revive an offer. The catalog
        // loader already supplies a complete fallback during an outage.
        const visible = template.plans.flatMap(plan => {
            const cat = byId.get(plan.checkoutPlanId ?? PLAN_ID_BY_TEMPLATE_KEY[plan.key])
            if (!cat?.isPublic || !cat.isActive || cat.planType !== audience) return []
            return [{ plan: withCheckoutAvailability(buildPlan(plan, cat), checkout), cat }]
        }).sort((a, b) => a.cat.sortOrder - b.cat.sortOrder)
        const plans = visible.map(({ plan }) => plan)
        const comparisonRows = template.comparisonRows.filter(row => row.claim !== "reviewMonitoring" || preventionHubEnabled()).map(row => ({
            ...row,
            values: Object.fromEntries(visible.map(({ plan, cat }) => [
                plan.key, row.claim ? comparisonValue(row.claim, cat) : row.values[plan.key],
            ])),
        }))
        const unavailable = !checkout.available && CHECKOUT_UNAVAILABLE_COPY[checkout.reason ?? "unconfigured"]
        let faqItems = template.faqItems.map(item =>
            unavailable && item.checkoutQuestion ? { ...item, answer: unavailable } : item
        )
        if (audience === "policyholder") {
            const free = visible.find(({ plan }) => plan.key === "free")?.cat
            if (!free || free.monthlyEur !== 0) faqItems = faqItems.slice(1)
            else if ("policies" in free.entitlements) {
                const limit = countLabel("policies", free.entitlements.policies)
                const [first, ...others] = faqItems
                faqItems = [{ ...first, answer: {
                    el: first.answer.el.replace(FREE_UP_TO.el, limit.el.toLocaleLowerCase("el")),
                    en: first.answer.en.replace(FREE_UP_TO.en, limit.en.toLowerCase()),
                } }, ...others]
            }
        }
        return { ...template, plans, comparisonRows, faqItems }
    }
    return { policyholder: build("policyholder"), agent: build("agent") }
}
