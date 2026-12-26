"use client"

import { campaignStep } from "@/lib/intelligence/campaign"
import { monthlyAmount } from "@/lib/intelligence/plan"
import { useEffect, useMemo, useState, Suspense } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { z } from "zod"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, Lock } from "lucide-react"
import { takeLandingEmail } from "@/lib/auth/landing-email"
import { registerUser } from "../actions"
import { trackLandingEvent } from "@/lib/landing/analytics"
import { authHref } from "@/lib/seo/locale-links"
import { useLanguage } from "@/contexts/LanguageContext"
import { AuthShell } from "@/components/auth/AuthShell"
import { TrustPanel, MobileTrustFacts } from "@/components/auth/TrustPanel"
import { AGENT_SIGN_IN } from "@/lib/auth/agent-host"
import { SocialAuthRow } from "@/components/auth/SocialAuthRow"
import { AuthDivider } from "@/components/auth/AuthDivider"
import { FormField, AUTH_INPUT_CLASS } from "@/components/auth/FormField"
import { PasswordField } from "@/components/auth/PasswordField"
import { TermsCheckbox } from "@/components/auth/TermsCheckbox"
import { FormError } from "@/components/auth/FormError"
import { RoleSwitchLink } from "@/components/auth/RoleSwitchLink"
import type { InvitationSummary } from "@/lib/invites/describe-invite"
import { carriedAgentPlan } from "@/lib/pricing/carried-agent-plan"
import { liveProvidersFor } from "@/lib/auth/social-providers"
import type { CheckoutBlockReason } from "@/lib/pricing/stripe-mode"
import { checkoutUnavailableSentence } from "@/lib/pricing/checkout-unavailable-copy"
import { DELETION_ON_REQUEST, FREE_AGENT_LIMIT, FREE_PLAN_LIMIT } from "@/lib/marketing/limit-statement"

/**
 * The two signup screens (brief §2.4/§2.5), on the split AuthShell:
 *
 *  - policyholder: email, password, terms — three fields, one checkbox;
 *  - agent: + full name.
 *
 * The phone field is GONE (docs/auth-audit.md §7): it was the synthetic login
 * identifier, which skipped verification and had no recovery. Email is the
 * identity for both roles now. Validation is inline: a message
 * first appears on blur and clears while the field is corrected; one message per field, phrased as what to do; server errors land
 * in the same slots — never a toast. Copy differs per role: the agent is
 * not storing their own policies.
 */

const zodErrors: Record<string, { el: string; en: string }> = {
    name_required: { el: "Γράψτε το ονοματεπώνυμό σας — το βλέπουν οι πελάτες σας.", en: "Enter your full name — your clients will see it." },
    email_required: { el: "Χρειάζομαι ένα email για να σας στέλνω τις υπενθυμίσεις.", en: "I need an email to send your reminders to." },
    email_invalid: { el: "Ελέγξτε τη διεύθυνση email — δεν φαίνεται πλήρης.", en: "Check the email address — it looks incomplete." },
    password_short: { el: "Χρησιμοποιήστε τουλάχιστον 8 χαρακτήρες.", en: "Use at least 8 characters." },
    terms_required: { el: "Για να συνεχίσετε, αποδεχθείτε τους όρους.", en: "To continue, accept the terms." },
}

function getZodError(message: string | undefined, language: "el" | "en"): string {
    if (!message) return ""
    const entry = zodErrors[message]
    return entry ? entry[language] : message
}

function buildSchema(role: "policyholder" | "agent") {
    return z.object({
        fullName: role === "agent" ? z.string().trim().min(1, "name_required") : z.string().optional(),
        email: z
            .string()
            .trim()
            .toLowerCase()
            .min(1, "email_required")
            .refine((value) => z.email().safeParse(value).success, "email_invalid"),
        password: z.string().min(8, "password_short"),
        termsAccepted: z.boolean().refine((value) => value, "terms_required"),
    })
}

type SignupFormValues = z.infer<ReturnType<typeof buildSchema>>

interface SignUpProps {
    fixedRole: "policyholder" | "agent"
    /** Resolved server-side from the ALLOW_REGISTRATIONS flag; see lib/auth/registration-gate.ts. */
    registrationsOpen: boolean
    checkoutBlock?: CheckoutBlockReason | null
    /** Resolved server-side from the link's token; null when there is none, or it no longer works. */
    invitation?: InvitationSummary | null
}

/**
 * What the signup URL shows while new registrations are paused.
 *
 * The last sentence is load-bearing, not politeness: an agent's invited
 * customer IS still allowed through, and some of them arrive here without the
 * token in the URL because they typed the address rather than following the
 * link. Without that line the product would be refusing people it has in fact
 * exempted, and they would have no way to find out.
 */
function RegistrationsClosed({ locale }: { locale: "el" | "en" }) {
    const t = (el: string, en: string) => (locale === "el" ? el : en)
    return (
        <AuthShell>
            <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary">
                {t("Οι νέες εγγραφές είναι προσωρινά κλειστές.", "New registrations are paused.")}
            </h1>
            <p className="mt-g-4 text-g-body text-fg-secondary">
                {t(
                    "Δεν δεχόμαστε νέους λογαριασμούς αυτή τη στιγμή. Αν έχετε ήδη λογαριασμό, μπορείτε να συνδεθείτε κανονικά.",
                    "We are not accepting new accounts right now. If you already have an account, you can still log in as usual.",
                )}
            </p>
            <p className="mt-g-3 text-g-body text-fg-secondary">
                {t(
                    "Αν σας προσκάλεσε ο ασφαλιστικός σας σύμβουλος, χρησιμοποιήστε τον σύνδεσμο της πρόσκλησης — αυτός εξακολουθεί να λειτουργεί.",
                    "If your insurance advisor invited you, use the link in their invitation — that still works.",
                )}
            </p>
            <div className="mt-g-6 border-t border-border-subtle pt-g-5">
                <Link
                    href={authHref("/auth/signin", locale)}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-g-pill bg-action-primary-bg px-g-6 py-g-3 text-base font-semibold text-fg-on-brand transition-colors duration-200 hover:bg-action-primary-hover focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-border-focus"
                >
                    {t("Σύνδεση", "Log in")}
                </Link>
            </div>
        </AuthShell>
    )
}

function SignUpForm({ fixedRole, registrationsOpen, checkoutBlock, invitation }: SignUpProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { language, t: dict } = useLanguage()
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const locale: "el" | "en" = language === "el" ? "el" : "en"

    const source = searchParams.get("source") || "signup_direct"
    const token = searchParams.get("token") || ""
    const selectedPlan = searchParams.get("plan") || ""
    const selectedBilling = searchParams.get("billing") || ""
    // The sign-in link keeps the way back to an invite (journeys audit A18):
    // an existing account that signs in from here lands on /invite/{token},
    // which redeems it. Without it the invite was never accepted.
    const signinBase = authHref(fixedRole === "agent" ? AGENT_SIGN_IN : "/auth/signin", locale)
    const intelligence = fixedRole === "agent" && !token && !selectedPlan && source === "intelligence"
    // The plan picked before the form: an existing account finds it on its own plans page.
    const plansHref = fixedRole === "agent"
        ? carriedAgentPlan(selectedPlan, selectedBilling)?.href
        : selectedPlan === "ph-plus" || selectedPlan === "ph-pro"
            ? `/upgrade${selectedBilling === "annual" ? "?billing=annual" : ""}#plan-${selectedPlan}` : undefined
    const signinHref = token
        ? `${signinBase}${signinBase.includes("?") ? "&" : "?"}callbackUrl=${encodeURIComponent(`/invite/${token}`)}`
        : intelligence ? authHref("/auth/signin?as=agent&callbackUrl=%2Fmarket-desk", locale)
        : plansHref ? `${signinBase}${signinBase.includes("?") ? "&" : "?"}callbackUrl=${encodeURIComponent(plansHref)}` : signinBase

    const role = fixedRole
    const otherRole = role === "policyholder" ? "agent" : "policyholder"
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [serverError, setServerError] = useState<string | null>(null)
    const [accountExists, setAccountExists] = useState(false)
    const [signupSuccess, setSignupSuccess] = useState(false)
    // Set when the address belongs to an advisor-created row: nothing was
    // created, a link went to the inbox (journeys audit A1).
    const [pendingEmail, setPendingEmail] = useState<string | null>(null)

    const schema = useMemo(() => buildSchema(role), [role])
    const {
        register,
        getValues,
        setValue,
        handleSubmit,
        control,
        formState: { errors },
    } = useForm<SignupFormValues>({
        resolver: zodResolver(schema),
        defaultValues: { fullName: "", email: searchParams.get("email")?.trim().slice(0, 254) || "", password: "", termsAccepted: false },
        // A message first appears on blur, never while typing (brief §2.4). Once
        // shown it clears on change: clearing it on the blur caused by pressing
        // the next control moved that control away between press and release,
        // so the click on the terms box or the button was lost.
        mode: "onTouched",
        reValidateMode: "onChange",
    })
    const passwordValue = useWatch({ control, name: "password" }) || ""

    const showingForm = registrationsOpen || Boolean(token)

    useEffect(() => {
        if (role !== "policyholder" || source !== "landing_hero") return
        // The auth language boundary can replace its initial fallback form.
        // Consume the handoff only once the mounted form reaches the screen.
        const frame = requestAnimationFrame(() => {
            const email = takeLandingEmail()
            if (showingForm && email && !getValues("email")) setValue("email", email)
        })
        return () => cancelAnimationFrame(frame)
    }, [role, source, showingForm, getValues, setValue])

    useEffect(() => {
        // A closed page is not a signup page view. Counting it as one would
        // inflate the top of the funnel with people who never saw a form, and
        // make the conversion rate below it read as a collapse rather than as
        // the switch being off. Recorded as its own event instead, because how
        // many people arrive while signup is paused is worth knowing.
        trackLandingEvent(showingForm ? "page_view_signup" : "page_view_signup_closed", {
            role,
            source,
            locale: language,
        })
    }, [language, role, source, showingForm])

    // An invited customer arrives with ?token=..., and the invite exemption in
    // lib/auth/registration-gate.ts means their signup genuinely will succeed —
    // so they keep the form. Everyone else gets the notice. This is presentation
    // only: registerUser is what actually decides, and it re-checks the address.
    if (!showingForm) {
        return <RegistrationsClosed locale={locale} />
    }

    // Copy per role (§2.5): the promise for the person; the workbench for the
    // professional. One H1 per page; the H1 is the promise, the button is the act.
    const copy =
        role === "policyholder"
            ? {
                  h1: t("Δείτε τι πραγματικά σας καλύπτει.", "See what actually covers you."),
                  sub: t(
                      "Προσθέστε ένα ασφαλιστήριο, ελέγξτε τις καλύψεις και ορίστε υπενθύμιση λήξης.",
                      "Upload a policy or enter its details. Review recorded cover and set a reminder before it expires.",
                  ),
                  underCta: t(
                      `${FREE_PLAN_LIMIT.el}. Χωρίς κάρτα. ${DELETION_ON_REQUEST.el}`,
                      `${FREE_PLAN_LIMIT.en}. No card. ${DELETION_ON_REQUEST.en}`,
                  ),
              }
            : intelligence ? {
                  h1: "Insurance Intelligence",
                  sub: t("Δημιουργήστε λογαριασμό ασφαλιστή και επιβεβαιώστε το email σας. Στο επόμενο βήμα επιλέγετε αν θα προχωρήσετε στην πληρωμή.", "Create your agent account and verify your email. You can then review the subscription before paying."),
                  underCta: t("Η εγγραφή δεν σας χρεώνει. Η ανάλυση ανοίγει μετά την πληρωμή της συνδρομής.", "Creating an account does not charge you. Access to the analysis starts after payment."),
              } : {
                  h1: t("Δείτε τι λείπει από τους πελάτες σας.", "See what your clients are missing."),
                  sub: t(
                      "Ο πελάτης σας μοιράζεται όσα θέλει. Εσείς βλέπετε κενά, λήξεις και τι αξίζει να ρωτήσετε.",
                      "Your client shares what they choose. You see gaps, expiries, and what is worth asking.",
                  ),
                  underCta: t(`${FREE_AGENT_LIMIT.el}. Χωρίς κάρτα.`, `${FREE_AGENT_LIMIT.en}. No card.`),
              }

    const chosenPlan = token ? null
        : role === "policyholder" ? (selectedPlan === "ph-plus" ? "Plus" : selectedPlan === "ph-pro" ? "Family" : null)
        : carriedAgentPlan(selectedPlan)?.name ?? null
    // Accept an existing invitation before considering the subscription entry point.
    const oauthNext = token
        ? `/invite/${encodeURIComponent(token)}`
        : intelligence ? "/market-desk" : role === "agent" ? "/onboarding/agent" : "/onboarding"
    const invited = dict.auth.invitation
    const hasSocial = liveProvidersFor(role).length > 0
    const crossQuery = searchParams.toString()
    const crossHref = authHref(`/auth/signup/${otherRole}`, locale) + (crossQuery ? `${authHref(`/auth/signup/${otherRole}`, locale).includes("?") ? "&" : "?"}${crossQuery}` : "")

    const onSubmit = async (values: SignupFormValues) => {
        setServerError(null)
        setAccountExists(false)
        setIsSubmitting(true)
        const sanitizedEmail = values.email.trim().toLowerCase()

        const formData = new FormData()
        formData.append("email", sanitizedEmail)
        formData.append("password", values.password)
        formData.append("confirmPassword", values.password)
        formData.append("name", role === "agent" ? (values.fullName || "").trim() : "")
        formData.append("role", role)
        formData.append("language", language)
        formData.append("termsAccepted", String(values.termsAccepted))
        formData.append("marketingConsent", "false")
        if (token) formData.append("token", token)
        if (selectedPlan) formData.append("selectedPlan", selectedPlan)
        if (selectedBilling) formData.append("selectedBilling", selectedBilling)

        try {
            trackLandingEvent("signup_started", { role, source, locale: language, identifier_type: "email" })
            trackLandingEvent("signup_start", { role, source, locale: language, identifier_type: "email" })
            const result = await registerUser(formData)

            if (!result.success) {
                setAccountExists("code" in result && result.code === "ACCOUNT_EXISTS")
                const err =
                    typeof result.error === "string"
                        ? result.error
                        : Object.values((result.error || {}) as Record<string, string[]>).flat().join(", ") ||
                          t("Η εγγραφή απέτυχε", "Signup failed")
                setServerError(err)
                setIsSubmitting(false)
                return
            }

            if ("warning" in result && result.warning) {
                setServerError(result.warning)
                setAccountExists(true)
                setIsSubmitting(false)
                return
            }

            if ("verificationPending" in result && result.verificationPending) {
                setPendingEmail(sanitizedEmail)
                setIsSubmitting(false)
                return
            }

            if (intelligence) campaignStep("registered")
            trackLandingEvent("signup_completed", { role, source, locale: language, identifier_type: "email" })
            trackLandingEvent("signup_complete", { role, source, locale: language, identifier_type: "email" })
            setSignupSuccess(true)
            router.push(intelligence && result.redirect?.startsWith("/auth/signup/confirmation?") ? result.redirect + "&source=intelligence" : result.redirect || "/onboarding")
        } catch {
            setServerError(t("Κάτι πήγε στραβά. Δοκιμάστε ξανά.", "Something went wrong. Please try again."))
            setIsSubmitting(false)
        }
    }

    if (pendingEmail) {
        return (
            <AuthShell panel={<TrustPanel variant={role} />}>
                <div data-signup-claim-pending>
                    <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary">{dict.auth.claim.pendingTitle}</h1>
                    <p className="mt-g-3 text-g-body text-fg-secondary [overflow-wrap:anywhere]">
                        {dict.auth.claim.pendingBody.replace("{email}", pendingEmail)}
                    </p>
                </div>
            </AuthShell>
        )
    }

    return (
        <AuthShell panel={<TrustPanel variant={role} />}>
            <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary [overflow-wrap:anywhere]">
                {invitation ? (invitation.inviter ? invited.titleFrom.replace("{name}", invitation.inviter) : invited.title) : copy.h1}
            </h1>
            {invitation ? <p className="mt-g-3 text-g-body text-fg-secondary">{invited[invitation.kind]}</p> : chosenPlan ? (
                <p className="mt-g-3 text-g-body text-fg-secondary">
                    {t(`Επιλέξατε το ${chosenPlan}. Με την εγγραφή ξεκινάτε με το δωρεάν πλάνο, χωρίς χρέωση.`,
                        `You selected ${chosenPlan}. Signing up starts you on the free plan, with no charge.`)}
                    {checkoutBlock && <> {checkoutUnavailableSentence(checkoutBlock, language)}</>}
                </p>
            ) : <p className="mt-g-3 text-g-body text-fg-secondary">{copy.sub}</p>}

            {intelligence && (
                <p data-fact="intelligence.price" className="mt-g-3 text-g-body font-semibold text-foreground">
                    {monthlyAmount(locale)} {t("τον μήνα με ΦΠΑ · Για επαγγελματίες στην Ελλάδα", "a month including VAT · For professionals in Greece")}
                </p>
            )}

            {hasSocial && (
                <div className="mt-g-6">
                    <SocialAuthRow role={role} locale={locale} next={oauthNext} showTermsNote />
                    <AuthDivider label={t("ή", "or")} />
                </div>
            )}

            <form noValidate onSubmit={handleSubmit(onSubmit)} className={`flex flex-col gap-g-5 ${hasSocial ? "" : "mt-g-6"}`}>
                {role === "agent" && (
                    <FormField id="signup-name" label={t("Ονοματεπώνυμο", "Full name")} error={getZodError(errors.fullName?.message, language) || null}>
                        <input
                            type="text"
                            autoComplete="name"
                            autoCapitalize="words"
                            placeholder={t("π.χ. Μαρία Παπαδοπούλου", "e.g. Maria Papadopoulou")}
                            className={AUTH_INPUT_CLASS}
                            {...register("fullName")}
                        />
                    </FormField>
                )}

                <FormField id="signup-email" label="Email" error={getZodError(errors.email?.message, language) || null}>
                    <input
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder="name@example.com"
                        className={AUTH_INPUT_CLASS}
                        {...register("email")}
                    />
                </FormField>

                <PasswordField
                    id="signup-password"
                    locale={locale}
                    label={t("Κωδικός πρόσβασης", "Password")}
                    error={getZodError(errors.password?.message, language) || null}
                    value={passwordValue}
                    inputProps={{ autoComplete: "new-password", ...register("password") }}
                />

                <TermsCheckbox
                    locale={locale}
                    error={getZodError(errors.termsAccepted?.message, language) || null}
                    inputProps={register("termsAccepted")}
                />

                <FormError id="signup-server-error">{serverError}</FormError>
                {accountExists && (
                    <Link
                        href={signinHref}
                        className="-mt-g-3 inline-block min-h-6 py-1 text-g-body-sm font-semibold text-fg-brand underline decoration-border-strong underline-offset-4 hover:decoration-current"
                    >
                        {dict.auth.signupErrors.signInInstead}
                    </Link>
                )}

                <button
                    type="submit"
                    disabled={isSubmitting || signupSuccess}
                    aria-busy={isSubmitting || undefined}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-g-2 rounded-g-pill bg-action-primary-bg px-g-6 py-g-3 text-base font-semibold text-fg-on-brand transition-colors duration-200 hover:bg-action-primary-hover disabled:opacity-60 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-border-focus"
                >
                    {(isSubmitting || signupSuccess) && <Loader2 aria-hidden className="size-4 animate-spin" />}
                    {signupSuccess
                        ? t("Ο λογαριασμός δημιουργήθηκε", "Account created")
                        : t("Δημιουργία λογαριασμού", "Create account")}
                </button>

                <p className="text-center text-g-caption text-fg-secondary">{copy.underCta}</p>

                {/* Spec v2 §25.2: the GDPR badge on the signup screen — the same
                    trust line the sign-in page carries. */}
                <div data-gdpr-badge className="mt-g-2 flex items-center gap-g-3 rounded-g-md bg-surface-sunken px-g-4 py-g-3">
                    <Lock aria-hidden className="size-4 flex-shrink-0 text-fg-brand" />
                    <div className="min-w-0 flex-1">
                        <p className="text-g-caption font-semibold text-fg-primary">{t("AES-256 κρυπτογράφηση", "AES-256 encryption")}</p>
                        <p className="text-g-caption text-fg-secondary">{t("Δεν αποθηκεύουμε κωδικούς σε απλό κείμενο.", "Passwords are never stored in plaintext.")}</p>
                    </div>
                    <span className="flex-shrink-0 rounded-g-pill bg-state-covered-fill px-g-2 py-g-1 text-g-caption font-semibold text-state-covered">GDPR</span>
                </div>
            </form>

            <div className="mt-g-6 flex flex-col gap-g-3 border-t border-border-subtle pt-g-5">
                <RoleSwitchLink locale={locale} target={otherRole} href={crossHref} />
                <p className="text-center text-g-body-sm text-fg-secondary">
                    {t("Έχετε ήδη λογαριασμό;", "Already have an account?")}{" "}
                    <Link
                        href={signinHref}
                        className="inline-block min-h-6 py-1 font-semibold text-fg-brand underline decoration-border-strong underline-offset-4 hover:decoration-current"
                    >
                        {t("Σύνδεση", "Log in")}
                    </Link>
                </p>
            </div>

            <MobileTrustFacts />
        </AuthShell>
    )
}

export function SignUpFormPage(props: SignUpProps) {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-dvh items-center justify-center bg-surface-base">
                    <Loader2 aria-hidden className="size-7 animate-spin text-fg-brand" />
                </div>
            }
        >
            <SignUpForm {...props} />
        </Suspense>
    )
}
