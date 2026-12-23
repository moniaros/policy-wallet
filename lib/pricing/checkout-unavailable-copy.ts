/**
 * The ONE sentence a surface shows instead of a buy button when this
 * deployment cannot take money (`publicCheckoutAvailability()`,
 * lib/pricing/stripe-mode.ts), and the ONE way to recognise the refusal the
 * checkout door returns for the same reason.
 *
 * CLIENT-SAFE: a type import from stripe-mode and nothing else, so the public
 * pricing card can use it without pulling the server module or the ~194 KB
 * dictionary into a marketing page (docs/design/I18N_CONSUMER_MAP.md). That is
 * also why the sentence is a bilingual pair here rather than an el.ts key: the
 * pricing card that first said it renders on the public site, and every in-app
 * door must say exactly the same thing.
 *
 * Said plainly, in the reader's language, with no apology and no jargon: we are
 * not taking the payment right now. It never names Stripe, keys or modes — that
 * is our problem, not the reader's — and it never says «try again», because a
 * retry cannot succeed until the deployment changes.
 *
 * Why this exists (journeys audit 2026-11-25, A2): only the public pricing card
 * knew the door was closed. UpgradeModal, CarriedPlanCard, /upgrade,
 * /account/plan and the sign-up confirmation card all offered a live button
 * that ended in «Δοκιμάστε ξανά». Guard:
 * tests/unit/checkout-callers-read-availability.test.ts.
 */
import type { CheckoutBlockReason } from "@/lib/pricing/stripe-mode"

type Bilingual = { el: string; en: string }

/** The error code `createCheckoutSession` throws and the checkout route returns. */
export const CHECKOUT_UNAVAILABLE_CODE = "CHECKOUT_UNAVAILABLE"

export const CHECKOUT_UNAVAILABLE_COPY: Record<CheckoutBlockReason, Bilingual> = {
    sandbox_in_production: {
        el: "Οι online αγορές είναι προσωρινά κλειστές. Ρωτήστε μας πότε θα είναι διαθέσιμο το πλάνο.",
        en: "Online purchases are paused right now. Contact us to ask about availability.",
    },
    awaiting_opening: {
        el: "Οι online αγορές είναι προσωρινά κλειστές. Ρωτήστε μας πότε θα είναι διαθέσιμο το πλάνο.",
        en: "Online purchases are paused right now. Contact us to ask about availability.",
    },
    unconfigured: {
        el: "Οι online αγορές είναι προσωρινά κλειστές. Ρωτήστε μας πότε θα είναι διαθέσιμο το πλάνο.",
        en: "Online purchases are paused right now. Contact us to ask about availability.",
    },
}

/**
 * The sentence for a refusal. A refusal whose reason is unknown (the client
 * learned it from the door's error code, not from the plan facts) reads the
 * same: both reasons say the same thing to the reader by design.
 */
export function checkoutUnavailableSentence(
    reason: CheckoutBlockReason | null | undefined,
    language: string
): string {
    const pair = CHECKOUT_UNAVAILABLE_COPY[reason ?? "unconfigured"] ?? CHECKOUT_UNAVAILABLE_COPY.unconfigured
    return language === "en" ? pair.en : pair.el
}

/**
 * Did the checkout door refuse because this deployment cannot take money?
 * Reads the `/api/v1/billing/checkout` error envelope
 * (`{ error: { code } }`) and the `upgradeSubscription` result (`{ code }`).
 */
export function isCheckoutUnavailable(payload: unknown): boolean {
    if (!payload || typeof payload !== "object") return false
    const record = payload as { code?: unknown; error?: unknown }
    if (record.code === CHECKOUT_UNAVAILABLE_CODE) return true
    const error = record.error
    return Boolean(
        error && typeof error === "object" && (error as { code?: unknown }).code === CHECKOUT_UNAVAILABLE_CODE
    )
}
