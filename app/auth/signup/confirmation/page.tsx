"use client"

import { AnnualCostNotice } from "@/components/monetization/AnnualCostNotice"
import { PlanOpening } from "@/components/monetization/PlanOpening"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { AlertCircle, ArrowRight, CheckCircle2, CreditCard, Loader2, Mail, RefreshCw } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { AuthShell } from "@/components/auth/AuthShell"
import { AUTH_NOTICE_COVERED_CLASS, AUTH_NOTICE_GAP_CLASS, AUTH_PRIMARY_LINK_CLASS } from "@/components/auth/FormField"
import { Button } from "@/src/design-system"
import { authHref } from "@/lib/seo/locale-links"
import { completeOnboardingStep } from "@/app/onboarding/actions"
import { resendVerificationEmail } from "@/app/auth/actions"
import { trackLandingEvent } from "@/lib/landing/analytics"
import { isSyntheticPhoneEmail } from "@/lib/auth/phone-auth"
import { BillingPeriod, VALID_PLAN_IDS, ValidPlanId, publicPricingContent } from "@/lib/pricing/public-pricing-content"
import { getSignupCheckpointState } from "./actions"
import { trialDisclosure } from "@/lib/pricing/trial-disclosure"
import { usePlanFacts } from "@/components/monetization/PlanFactsProvider"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { checkoutUnavailableSentence } from "@/lib/pricing/checkout-unavailable-copy"

function resolvePlanDisplayName(planId: string, language: "el" | "en"): string | null {
    for (const audience of Object.values(publicPricingContent)) {
        for (const plan of audience.plans) {
            if (plan.checkoutPlanId === planId || plan.key === planId) {
                return plan.name[language]
            }
        }
    }
    return null
}

/** The pricing view model's rule: a plan takes payment when it checks out and is not «contact us». */
function planTakesPayment(planId: string): boolean {
    for (const audience of Object.values(publicPricingContent)) {
        for (const plan of audience.plans) {
            if (plan.checkoutPlanId === planId || plan.key === planId) {
                return Boolean(plan.checkoutPlanId) && !plan.isContactPlan
            }
        }
    }
    return false
}

function SignupConfirmationContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { language } = useLanguage()
    // Internal auth links must carry the pinned language; a bare href
    // dropped an English visitor onto the Greek sign-in page.
    const authLocale: "el" | "en" = language === "el" ? "el" : "en"
    const t = (el: string, en: string) => (language === "el" ? el : en)

    const role = searchParams.get("role") === "agent" ? "agent" : "policyholder"
    const queryEmail = searchParams.get("email")?.trim().toLowerCase() || ""
    const rawPlan = searchParams.get("plan") || ""
    const selectedPlan: ValidPlanId | "" = (VALID_PLAN_IDS as readonly string[]).includes(rawPlan) ? (rawPlan as ValidPlanId) : ""
    const intelligence = role === "agent" && !selectedPlan && searchParams.get("source") === "intelligence"
    const selectedBilling: BillingPeriod | "" = searchParams.get("billing") === "annual" ? "annual" : searchParams.get("billing") === "monthly" ? "monthly" : ""
    const planDisplayName = selectedPlan ? resolvePlanDisplayName(selectedPlan, language) : null
    // Family carries a trial: say so, with the price that follows it (PW-C02-D10).
    const { tierPricing, checkout } = usePlanFacts()
    const familyFacts = tierPricing("pro")
    const chosenPrice = selectedPlan === "ph-plus" ? tierPricing("plus") : selectedPlan === "ph-pro" ? familyFacts : null
    // A paid plan picked on /pricing cannot be activated on a deployment that
    // takes no payments: the card then says so in the pricing card's words
    // instead of promising activation (journeys audit 2026-11-25, A2).
    const selectedPlanIsPaid = Boolean(selectedPlan) && planTakesPayment(selectedPlan)
    const selectedPlanBlocked = selectedPlanIsPaid && !checkout.available
    const selectedTrial =
        selectedPlan === "ph-pro"
            ? trialDisclosure(familyFacts.trialDays, selectedBilling === "annual" ? familyFacts.annualEur : familyFacts.monthlyEur, selectedBilling === "annual" ? "annual" : "monthly")
            : null

    const [localInbox, setLocalInbox] = useState<string | null>(null)
    const [deliveryFailed, setDeliveryFailed] = useState(searchParams.get("delivery") === "failed")
    const [email, setEmail] = useState(queryEmail)
    const [required, setRequired] = useState(true)
    const [isVerified, setIsVerified] = useState(false)
    const [needsEmailVerification, setNeedsEmailVerification] = useState(Boolean(queryEmail && !isSyntheticPhoneEmail(queryEmail)))
    const [isAuthenticated, setIsAuthenticated] = useState(true)
    const [loadingState, setLoadingState] = useState(true)
    const [isCheckingVerification, setIsCheckingVerification] = useState(false)
    const [isResending, setIsResending] = useState(false)
    const [isContinuing, setIsContinuing] = useState(false)
    const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null)
    const trackedViewRef = useRef(false)

    useEffect(() => {
        let isMounted = true

        const loadCheckpointState = async () => {
            try {
                const checkpoint = await getSignupCheckpointState()
                if (!isMounted) return
                setLocalInbox(checkpoint.localInbox ?? null)
                setRequired(checkpoint.required)
                setIsAuthenticated(checkpoint.authenticated)
                if (checkpoint.email) {
                    setEmail(checkpoint.email)
                }
                // A return to this tab may have found the verification already.
                setIsVerified((known) => known || checkpoint.verified)
                setNeedsEmailVerification(checkpoint.needsEmailVerification)
            } catch {
                if (isMounted) setIsAuthenticated(false)
            } finally {
                if (isMounted) {
                    setLoadingState(false)
                }
            }
        }

        void loadCheckpointState()
        return () => {
            isMounted = false
        }
    }, [])

    useEffect(() => {
        if (trackedViewRef.current || loadingState) return
        trackedViewRef.current = true

        trackLandingEvent("signup_checkpoint_viewed", {
            role,
            locale: language,
            has_email: Boolean(email),
            needs_email_verification: needsEmailVerification,
            verified: isVerified,
            ...(selectedPlan ? { selected_plan: selectedPlan } : {}),
            ...(selectedBilling ? { selected_billing: selectedBilling } : {}),
        })

        if (needsEmailVerification) {
            trackLandingEvent("email_verification_viewed", {
                role,
                locale: language,
                source: "signup_checkpoint",
            })
        }
    }, [email, isVerified, language, loadingState, needsEmailVerification, role])

    // The link opens in the mail app or another tab. Coming back here should
    // find the page up to date, not still asking for a step already done.
    // Listens from the start: the return can come before the first check ends.
    useEffect(() => {
        if (isVerified) return
        let checking = false
        const recheck = async () => {
            if (checking || document.visibilityState !== "visible") return
            checking = true
            try {
                const checkpoint = await getSignupCheckpointState()
                if (!checkpoint.verified) return
                setNotice(null)
                setIsVerified(true)
                setNeedsEmailVerification(checkpoint.needsEmailVerification)
            } catch {
                // Best effort; the button still checks and reports a failure.
            } finally {
                checking = false
            }
        }
        document.addEventListener("visibilitychange", recheck)
        window.addEventListener("focus", recheck)
        return () => {
            document.removeEventListener("visibilitychange", recheck)
            window.removeEventListener("focus", recheck)
        }
    }, [isVerified])

    const copy = useMemo(() => ({
        heading: t("Ο λογαριασμός σας είναι έτοιμος", "Your wallet account is ready"),
        subtitle: t("Προσθέστε ένα ασφαλιστήριο ή ξεκινήστε με μερικές προαιρετικές ερωτήσεις.", "Add a policy or start with a few optional questions."),
        verifyTitle: t("Επαλήθευση email", "Verify your email"),
        verifyDesc: t("Ανοίξτε τον σύνδεσμο στο email σας μέσα σε μία ώρα. Αν δεν βλέπετε το μήνυμα, ελέγξτε και τα ανεπιθύμητα.", "Open the link in your email within one hour. If you can’t find it, check your spam folder."),
        deliveryFailed: t("Ο λογαριασμός δημιουργήθηκε, αλλά το email δεν στάλθηκε. Δοκιμάστε ξανά σε λίγο.", "Your account was created, but the email wasn’t sent. Try again shortly."),
        localOnly: t("Στην τοπική προεπισκόπηση τα email φτάνουν μόνο στα δοκιμαστικά εισερχόμενα.", "This preview delivers email only to the local test inbox."),
        openInbox: t("Άνοιγμα δοκιμαστικών εισερχομένων", "Open test inbox"),
        checkVerified: t("Έκανα επαλήθευση, συνέχεια", "I verified, continue"),
        resend: t("Επαναποστολή email", "Resend verification email"),
        startSetup: t("Έναρξη ρύθμισης", "Start setup"),
        skip: t("Συνέχεια και επαλήθευση αργότερα", "Continue and verify later"),
        verifyPending: t("Δεν έχει ολοκληρωθεί ακόμα η επαλήθευση. Ελέγξτε ξανά το email σας.", "Verification is not complete yet. Please check your email again."),
        verificationSuccess: t("Το email επαληθεύτηκε. Συνεχίζουμε.", "Email verified. Continuing."),
        resendSuccess: t("Στάλθηκε νέο email επαλήθευσης.", "Verification email sent again."),
        resendError: t("Αποτυχία αποστολής email επαλήθευσης.", "Failed to resend verification email."),
        authMissing: t("Η συνεδρία έληξε. Συνδεθείτε ξανά για να συνεχίσετε.", "Your session expired. Sign in again to continue."),
        signin: t("Μετάβαση σε σύνδεση", "Go to sign in"),
        loading: t("Φόρτωση...", "Loading..."),
        selectedPlanTitle: t("Το πλάνο σας", "Your selected plan"),
        selectedPlanBillingMonthly: t("Μηνιαία χρέωση", "Monthly billing"),
        selectedPlanBillingAnnual: t("Ετήσια χρέωση", "Annual billing"),
        selectedPlanNote: t("Για την ενεργοποίηση χρειάζεται επιβεβαίωση αγοράς.", "You can review your selection before you pay."),
    }), [language])

    const handleCheckVerification = async () => {
        setNotice(null)
        setIsCheckingVerification(true)
        try {
            trackLandingEvent("email_verification_check_clicked", {
                locale: language,
                source: "signup_checkpoint",
            })

            const checkpoint = await getSignupCheckpointState()
            if (checkpoint.email) {
                setEmail(checkpoint.email)
            }
            setIsAuthenticated(checkpoint.authenticated)
            setRequired(checkpoint.required)
            setIsVerified(checkpoint.verified)
            setNeedsEmailVerification(checkpoint.needsEmailVerification)

            if (!checkpoint.verified) {
                setNotice({ kind: "error", message: copy.verifyPending })
                return
            }

            trackLandingEvent("email_verified", {
                locale: language,
                source: "signup_checkpoint",
            })
            setNotice({ kind: "success", message: copy.verificationSuccess })
            await continueToOnboarding()
        } catch {
            setNotice({ kind: "error", message: t("Ο έλεγχος απέτυχε. Δοκιμάστε ξανά.", "Could not check verification. Try again.") })
        } finally {
            setIsCheckingVerification(false)
        }
    }

    const handleResend = async () => {
        if (!email) return
        setNotice(null)
        setIsResending(true)
        try {
            trackLandingEvent("email_verification_resend_clicked", {
                locale: language,
                source: "signup_checkpoint",
            })

            const result = await resendVerificationEmail(email, language)
            if (!result.success) {
                setNotice({ kind: "error", message: result.error || copy.resendError })
                return
            }

            setDeliveryFailed(false)
            if (searchParams.has("delivery")) {
                const url = new URL(window.location.href)
                url.searchParams.delete("delivery")
                window.history.replaceState(null, "", url)
            }
            setNotice({ kind: "success", message: copy.resendSuccess })
        } catch {
            setNotice({ kind: "error", message: copy.resendError })
        } finally {
            setIsResending(false)
        }
    }

    const continueToOnboarding = async () => {
        setNotice(null)
        setIsContinuing(true)
        try {
            trackLandingEvent("onboarding_checkpoint_continue_clicked", {
                locale: language,
                role,
            })

            await completeOnboardingStep(1, {
                onboardingEntryCompletedAt: new Date().toISOString(),
                onboardingEntrySource: "signup_checkpoint",
                ...(selectedPlan ? { selectedPlan } : {}),
                ...(selectedBilling ? { selectedBilling } : {}),
            })

            const onboardingParams = new URLSearchParams()
            if (selectedPlan) onboardingParams.set("plan", selectedPlan)
            if (selectedBilling) onboardingParams.set("billing", selectedBilling)
            const qs = onboardingParams.toString()
            // Each audience has its own onboarding flow — agents must not land
            // in the policyholder flow (it would create a PolicyholderProfile).
            if (intelligence) {
                router.push("/market-desk")
                return
            }
            const onboardingPath = role === "agent" ? "/onboarding/agent" : "/onboarding"
            router.push(`${onboardingPath}${qs ? `?${qs}` : ""}`)
        } catch {
            setNotice({
                kind: "error",
                message: t("Αποτυχία μετάβασης στα πρώτα βήματα. Δοκιμάστε ξανά.", "Could not continue to onboarding. Please try again."),
            })
        } finally {
            setIsContinuing(false)
        }
    }

    const showVerificationCard = Boolean(email) && needsEmailVerification && !isVerified
    const busy = isContinuing || isCheckingVerification || isResending

    return (
        <AuthShell>
            <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary">
                {loadingState ? copy.loading : !isAuthenticated ? copy.signin : showVerificationCard ? copy.verifyTitle : copy.heading}
            </h1>
            {!loadingState && isAuthenticated && !showVerificationCard && <p className="mt-g-3 text-g-body text-fg-secondary">{copy.subtitle}</p>}

            <div className="mt-g-6">
                    {loadingState ? (
                        <div className="flex items-center justify-center rounded-g-lg bg-surface-sunken p-g-6 text-g-body-sm text-fg-secondary">
                            <Loader2 aria-hidden className="mr-g-2 size-4 animate-spin text-fg-brand" />
                        </div>
                    ) : null}

                    {!loadingState && !isAuthenticated ? (
                        <div className="flex flex-col gap-g-4">
                            <div role="alert" className={AUTH_NOTICE_GAP_CLASS}>
                                <AlertCircle aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                                {copy.authMissing}
                            </div>
                            <Link
                                href={authHref(intelligence ? "/auth/signin?as=agent&callbackUrl=%2Fmarket-desk" : "/auth/signin", authLocale)}
                                className={AUTH_PRIMARY_LINK_CLASS}
                            >
                                {copy.signin}
                            </Link>
                        </div>
                    ) : null}

                    {!loadingState && isAuthenticated ? (
                        <div className="flex flex-col gap-g-4">
                            {/* Email verification card */}
                            {showVerificationCard ? (
                                <div className="rounded-g-lg bg-state-covered-fill p-g-4">
                                    <div className="flex items-center gap-g-2 break-all text-g-body-sm font-semibold text-state-covered">
                                        <Mail aria-hidden className="size-4" />
                                        {email}
                                    </div>
                                    <p className="mt-g-1 text-g-body-sm text-fg-secondary" role="status">
                                        {deliveryFailed ? copy.deliveryFailed : localInbox ? copy.localOnly : copy.verifyDesc}
                                    </p>
                                    {localInbox && (
                                        <a href={localInbox} target="_blank" rel="noopener noreferrer" className="mt-g-2 inline-block text-g-body-sm font-semibold underline">
                                            {copy.openInbox}
                                        </a>
                                    )}

                                </div>
                            ) : null}

                            {/* Notice */}
                            <AnimatePresence>
                                {notice ? (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0 }}
                                        className={notice.kind === "success" ? AUTH_NOTICE_COVERED_CLASS : AUTH_NOTICE_GAP_CLASS}
                                        role="status"
                                    >
                                        {notice.kind === "success" ? (
                                            <CheckCircle2 aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                                        ) : (
                                            <AlertCircle aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                                        )}
                                        <span>{notice.message}</span>
                                    </motion.div>
                                ) : null}
                            </AnimatePresence>

                            {/* Action buttons */}
                            <div className="flex flex-col gap-g-3">
                                {showVerificationCard ? (
                                    <>
                                        <Button
                                            type="button"
                                            size="lg"
                                            onClick={() => void handleCheckVerification()}
                                            disabled={busy}
                                            loading={isCheckingVerification}
                                            className="w-full"
                                        >
                                            {!isCheckingVerification && <CheckCircle2 aria-hidden className="size-4" />}
                                            {copy.checkVerified}
                                        </Button>

                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => void handleResend()}
                                            disabled={busy}
                                            loading={isResending}
                                            className="w-full"
                                        >
                                            {!isResending && <RefreshCw aria-hidden className="size-4" />}
                                            {copy.resend}
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        type="button"
                                        size="lg"
                                        onClick={() => void continueToOnboarding()}
                                        disabled={busy}
                                        loading={isContinuing}
                                        className="w-full"
                                    >
                                        {!isContinuing && <ArrowRight aria-hidden className="size-4" />}
                                        {copy.startSetup}
                                    </Button>
                                )}

                                {showVerificationCard && !required && (
                                    <Button type="button" variant="ghost" onClick={() => void continueToOnboarding()} disabled={busy} className="w-full">
                                        {copy.skip}
                                    </Button>
                                )}
                            </div>

                            {/* Selected plan: after the step in hand, which is the email. */}
                            {planDisplayName ? (
                                <div className="rounded-g-lg bg-state-covered-fill p-g-4">
                                    <div className="flex items-center gap-g-2 break-all text-g-body-sm font-semibold text-state-covered">
                                        <CreditCard aria-hidden className="size-4" />
                                        {copy.selectedPlanTitle}
                                    </div>
                                    <p className="mt-g-1 text-g-body-sm font-semibold text-fg-primary">
                                        {planDisplayName}
                                        {chosenPrice && ` · ${formatPlanPrice(selectedBilling === "annual" ? chosenPrice.annualEur : chosenPrice.monthlyEur, language)}`}
                                        {selectedPlanIsPaid && (selectedBilling || chosenPrice) ? ` — ${selectedBilling === "annual" ? copy.selectedPlanBillingAnnual : copy.selectedPlanBillingMonthly}` : ""}
                                    </p>
                                    {chosenPrice && selectedBilling === "annual" && (
                                        <AnnualCostNotice monthly={chosenPrice.monthlyEur} annual={chosenPrice.annualEur} language={language} />
                                    )}
                                    {!selectedPlanBlocked && selectedTrial ? (
                                        <p className="mt-g-1 text-g-caption font-semibold text-fg-primary">{selectedTrial[language]}</p>
                                    ) : null}
                                    {selectedPlanBlocked ? (
                                        <div data-checkout-unavailable={checkout.reason ?? "unconfigured"} className="mt-g-1 text-g-caption text-fg-secondary">
                                            {checkoutUnavailableSentence(checkout.reason, language)}
                                            <PlanOpening language={language} plan={planDisplayName} planId={selectedPlan} billing={selectedBilling || "monthly"} />
                                        </div>
                                    ) : (
                                        selectedPlanIsPaid && <p className="mt-g-1 text-g-caption text-fg-secondary">{copy.selectedPlanNote}</p>
                                    )}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
            </div>
        </AuthShell>
    )
}

export default function SignUpConfirmationPage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-dvh items-center justify-center bg-surface-base">
                    <Loader2 aria-hidden className="size-7 animate-spin text-fg-brand" />
                </div>
            }
        >
            <SignupConfirmationContent />
        </Suspense>
    )
}
