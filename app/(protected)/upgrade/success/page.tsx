export const runtime = 'nodejs'

import { CANCEL_ANYTIME } from "@/lib/marketing/cancellation-statement"
import Link from "next/link"
import { CheckCircle2, Clock3, CircleHelp, ShieldCheck } from "lucide-react"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { checkoutResult } from "@/lib/billing/checkout-result"
import { sanitizeReturnPath } from "@/lib/billing"
import { redirect } from "next/navigation"
import { FEATURE_GATES, getUpgradeCopy, tierUnlocks, type FeatureKey } from "@/lib/monetization"
import { UpgradeSuccessTracker } from "@/components/monetization/UpgradeSuccessTracker"
import { PlanAdditions } from "@/components/monetization/PlanAdditions"
import { formatDate } from "@/lib/i18n/format"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { TrialNotice, trialCopy } from "@/components/monetization/TrialNotice"
import { ActivationPoller } from "@/components/monetization/ActivationPoller"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

/**
 * Post-checkout landing. Verifies the Stripe session server-side and
 * activates the subscription immediately (idempotent with the webhook —
 * whichever fires first wins), then deep-links back to the feature the
 * user upgraded from. This page is the fix for the old dead-end
 * success_url (/wallet?session_id=… consumed by nothing).
 */

const COPY = {
    title: { el: "Η αναβάθμιση ολοκληρώθηκε", en: "Upgrade complete" },
    planTitle: { el: "Το πλάνο {plan} είναι ενεργό", en: "Your {plan} plan is active" },
    renews: { el: "Η συνδρομή ανανεώνεται αυτόματα στις", en: "The subscription renews automatically on" },
    manage: { el: "Διαχείριση συνδρομής", en: "Manage subscription" },
    body: {
        el: "Μπορείτε πλέον να προσθέσετε περισσότερα ασφαλιστήρια.",
        en: "You can now add more policies.",
    },
    agentBody: {
        el: "Μπορείτε πλέον να προσθέσετε περισσότερους πελάτες.",
        en: "You can now add more customers.",
    },
    pendingTitle: { el: "Η πληρωμή επεξεργάζεται", en: "Payment processing" },
    pendingBody: {
        el: "Μην πληρώσετε ξανά. Αν η αγορά δεν εμφανιστεί σε λίγα λεπτά, επικοινωνήστε μαζί μας.",
        en: "Please don’t pay again. If your purchase doesn’t appear in a few minutes, contact us.",
    },
    unknownTitle: { el: "Δεν μπορέσαμε να επιβεβαιώσουμε την αγορά", en: "We couldn’t verify this purchase" },
    unknownBody: {
        el: "Ελέγξτε τον λογαριασμό σας πριν δοκιμάσετε ξανά. Αν έχετε χρεωθεί και δεν βλέπετε την αγορά σας, επικοινωνήστε μαζί μας.",
        en: "Check your account before trying again. If you were charged and can’t see your purchase, contact us.",
    },
    checkAccount: { el: "Έλεγχος λογαριασμού", en: "Check account" },
    help: { el: "Βοήθεια και υποστήριξη", en: "Help and support" },
    cta: { el: "Συνέχεια", en: "Continue" },
    ctaAddPolicy: { el: "Προσθήκη ασφαλιστηρίου", en: "Add a policy" },
    ctaHome: { el: "Μετάβαση στο πορτοφόλι", en: "Go to wallet" },
    ctaAgentHome: { el: "Μετάβαση στην αρχική", en: "Go to home" },
    trust: {
        el: `Ασφαλής πληρωμή με Stripe · ${CANCEL_ANYTIME.el}`,
        en: `Secure payment with Stripe · ${CANCEL_ANYTIME.en}`,
    },
    tokensTitle: { el: "Η αγορά ολοκληρώθηκε", en: "Purchase complete" },
    tokensBody: {
        el: "Η αγορά καταχωρήθηκε στον λογαριασμό σας και είναι άμεσα διαθέσιμη.",
        en: "Your purchase was added to your account and is available immediately.",
    },
    reportTitle: { el: "Η αναφορά είναι διαθέσιμη", en: "Report unlocked" },
    reportBody: {
        el: "Όλα τα κενά κάλυψης του ασφαλιστηρίου σας είναι πλέον ορατά, μαζί με τις πλήρεις εξηγήσεις και προτάσεις.",
        en: "All coverage gaps of your policy are now visible, with full explanations and recommendations.",
    },
} as const

const pick = (pair: { el: string; en: string }, language: string) =>
    language === "el" ? pair.el : pair.en

export default async function UpgradeSuccessPage({
    searchParams,
}: {
    searchParams: Promise<{ session_id?: string; return?: string; feature?: string }>
}) {
    const { session_id: sessionId, return: returnParam, feature } = await searchParams
    const { dbUser } = await getAuthenticatedUser()
    if (!sessionId) redirect("/account/plan")
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const returnParamSafe = sanitizeReturnPath(returnParam)

    const result = await checkoutResult(dbUser.id, sessionId)
    const tokenPurchase = result.state === "tokens"
    const reportUnlock = result.state === "report"
    const pending = result.state === "pending"
    const activated = tokenPurchase || reportUnlock || result.state === "subscription"
    const StatusIcon = activated ? CheckCircle2 : pending ? Clock3 : CircleHelp
    const activatedPlanId = result.state === "subscription" ? result.planId : undefined
    const tier = activatedPlanId === "ph-pro" ? "pro" : activatedPlanId === "ph-plus" ? "plus" : null
    const featureKey = result.state === "subscription" && feature && result.feature === feature &&
        Object.hasOwn(FEATURE_GATES, feature) && tier && tierUnlocks(tier, FEATURE_GATES[feature as FeatureKey])
        ? feature as FeatureKey : null
    const featureCopy = featureKey ? getUpgradeCopy(featureKey, language) : null

    // A previous subscription cannot prove this checkout was successful.
    // Default the return target to the surface that matches the plan bought.
    const returnPath =
        returnParamSafe || (activatedPlanId?.startsWith("agent-") ? "/dashboard/agent" : "/wallet")

    return (
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-4">
            <div className="pw-card w-full max-w-md p-8 text-center">
                <div className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${activated ? "bg-primary-soft" : "bg-amber-100 dark:bg-amber-900/30"}`}>
                    <StatusIcon aria-hidden="true" className={`h-8 w-8 ${activated ? "text-primary dark:text-mint" : "text-amber-700 dark:text-amber-400"}`} />
                </div>
                <h1 className="mt-5 text-2xl font-semibold text-foreground">
                    {reportUnlock
                        ? pick(COPY.reportTitle, language)
                        : tokenPurchase
                            ? pick(COPY.tokensTitle, language)
                            : result.state === "subscription"
                                ? pick(COPY.planTitle, language).replace("{plan}", result.planName)
                                : pick(pending ? COPY.pendingTitle : COPY.unknownTitle, language)}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {reportUnlock
                        ? pick(COPY.reportBody, language)
                        : tokenPurchase
                            ? pick(COPY.tokensBody, language)
                            : activated
                                ? (featureCopy?.successMessage
                                    ?? (activatedPlanId?.startsWith("agent-")
                                        ? pick(COPY.agentBody, language)
                                        : pick(COPY.body, language)))
                                : pick(pending ? COPY.pendingBody : COPY.unknownBody, language)}
                </p>
                {result.state === "subscription" && result.trialRate && (
                    <TrialNotice rate={result.trialRate} language={language} showManage />
                )}
                {result.state === "subscription" && !result.trialRate && (
                    <div className="mt-4 rounded-xl bg-primary-soft p-3 text-start text-sm leading-relaxed text-foreground">
                        {result.rate && (
                            <p className="font-semibold">
                                {formatPlanPrice(result.rate.amountEur, language)} {trialCopy[language][result.rate.period]}
                            </p>
                        )}
                        {result.renewsAt && (
                            <p>{pick(COPY.renews, language)} {formatDate(result.renewsAt, language, { day: "numeric", month: "long" })}.</p>
                        )}
                        <Link href="/account/plan" className="inline-flex min-h-11 items-center font-semibold text-primary underline dark:text-mint">
                            {pick(COPY.manage, language)}
                        </Link>
                    </div>
                )}
                {tier && <PlanAdditions planId={activatedPlanId!} language={language} />}
                <Link
                    href={activated ? returnPath : "/account"}
                    className="pw-primary-button mt-6 w-full"
                >
                    {!activated ? pick(COPY.checkAccount, language) : featureCopy
                        ? featureCopy.successCta
                        : returnPath === "/dashboard/agent" ? pick(COPY.ctaAgentHome, language)
                        : returnPath === "/wallet" ? pick(COPY.ctaHome, language)
                        : returnPath === "/wallet/add" ? pick(COPY.ctaAddPolicy, language) : pick(COPY.cta, language)}
                </Link>
                {!activated && (
                    <Link href="/help" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary underline dark:text-mint">
                        {pick(COPY.help, language)}
                    </Link>
                )}
                {pending && <ActivationPoller key={sessionId} />}
                {activated && !tokenPurchase && !reportUnlock && (
                    <UpgradeSuccessTracker feature={featureKey ?? undefined} plan={activatedPlanId} />
                )}
                {activated && <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck aria-hidden="true" className="h-3.5 shrink-0 w-3.5 text-primary dark:text-mint" />
                    {pick(COPY.trust, language)}
                </p>}
            </div>
        </div>
    )
}
