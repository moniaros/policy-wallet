"use client"

import { AdminSignIn, PasskeyAvailability } from "./PasskeyAvailability"
import { Suspense, useContext, useId, useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { KeyRound, AlertCircle, ArrowRight, Lock, Mail, Phone, ShieldCheck } from "lucide-react"
import { startAuthentication } from "@simplewebauthn/browser"
import { createClient } from "@/lib/supabase/client"
import { useLanguage } from "@/contexts/LanguageContext"
import { AuthShell } from "@/components/auth/AuthShell"
import { TrustPanel } from "@/components/auth/TrustPanel"
import { SocialAuthRow } from "@/components/auth/SocialAuthRow"
import { AuthDivider } from "@/components/auth/AuthDivider"
import {
    AUTH_FOCUS_CLASS,
    AUTH_INPUT_CLASS,
    AUTH_LINK_CLASS,
    AUTH_NOTICE_COVERED_CLASS,
    AUTH_NOTICE_GAP_CLASS,
} from "@/components/auth/FormField"
import { FormError } from "@/components/auth/FormError"
import { Button } from "@/src/design-system"
import { cn } from "@/lib/utils"
import { liveProvidersFor } from "@/lib/auth/social-providers"
import { isLikelyEmail, resolveAuthEmailIdentifier } from "@/lib/auth/phone-auth"
import { getPostLoginRedirectByRole, sessionRoleClaim } from "@/lib/auth/role-routing"
import { adminDestination, claimHoldsAdmin } from "@/lib/auth/admin-host"
import { safeInternalPath } from "@/lib/auth/safe-redirect"
import { presentationCopy } from "@/lib/i18n/presentation"
import { useDialog } from "@/hooks/useDialog"
import { authHref, localizeHref } from "@/lib/seo/locale-links"

type Tab = "email" | "phone"
type ResetStep = "request" | "verify" | "success"

export default function SignInPage() {
    return (
        <Suspense fallback={<div role="status" aria-busy="true" className="min-h-screen" />}>
            <SignInForm />
        </Suspense>
    )
}

function rememberIdentifier(identifier: string) {
    try {
        window.localStorage.setItem("pw_quick_identifier", identifier)
    } catch {
        // Remembering an identifier is optional, even after successful authentication.
    }
}

// A redirect to sign-in inherits the email link's fragment in the browser.
// The server never saw that fragment when it built callbackUrl.
function subscribeToHashChange(update: () => void) {
    window.addEventListener("hashchange", update)
    return () => window.removeEventListener("hashchange", update)
}

function preventionFragment() {
    const { hash } = window.location
    // Carry only prevention anchors, never OAuth tokens or arbitrary fragments.
    return /^#(?:benefit|(?:action|benefit)(?::|%3A)[a-z0-9_-]+(?::|%3A)[a-z0-9_-]+|checkup-[a-z0-9_-]+)$/i.test(hash) ? hash : ""
}

function SignInForm() {
    const passkeysEnabled = useContext(PasskeyAvailability)
    const adminOnly = useContext(AdminSignIn)
    const router = useRouter()
    const { language, setLanguage, t } = useLanguage()
    const copy = t.auth.signInPage
    // Resolve notices at render time, even if language changed during a request.
    type Notice = keyof typeof copy
    const searchParams = useSearchParams()
    const destination = safeInternalPath(searchParams.get("callbackUrl"), "")
    // Agents and brokers arrive from agent.policywallet.gr (lib/auth/agent-host.ts).
    // Copy and sign-up role only: what an account may do comes from the account.
    const forAgents = !adminOnly && searchParams.get("as") === "agent"
    const audience = forAgents ? "agent" : "policyholder"
    const fragment = useSyncExternalStore(subscribeToHashChange, preventionFragment, () => "")
    const callbackUrl = destination === "/wellness" ? destination + fragment : destination
    const pwdRef = useRef<HTMLInputElement | null>(null)
    const identifierRef = useRef<HTMLInputElement | null>(null)
    // Same reason as signup: internal links must carry the pinned language.
    const locale: "el" | "en" = language === "el" ? "el" : "en"

    const [tab, setTab] = useState<Tab>("email")
    const [email, setEmail] = useState("")
    const [phone, setPhone] = useState("")
    const [password, setPassword] = useState("")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<Notice | null>(null)
    const [fieldErrors, setFieldErrors] = useState<{ identifier: boolean; password: boolean }>({
        identifier: false,
        password: false,
    })
    const [showResend, setShowResend] = useState(false)
    const [resending, setResending] = useState(false)
    const [resendMessage, setResendMessage] = useState<string | null>(null)

    const [showReset, setShowReset] = useState(false)
    // The password-reset overlay was a bare div: no trap, no Escape.
    const resetDialogRef = useDialog<HTMLDivElement>(closeReset, showReset)
    const resetTitleId = useId()
    const [resetStep, setResetStep] = useState<ResetStep>("request")
    const [resetEmail, setResetEmail] = useState("")
    const [resetOtp, setResetOtp] = useState("")
    const [resetPassword, setResetPassword] = useState("")
    const [resetConfirmPassword, setResetConfirmPassword] = useState("")
    const [resetError, setResetError] = useState<Notice | null>(null)
    const [resetNotice, setResetNotice] = useState<Notice | null>(null)
    const [resetLoading, setResetLoading] = useState(false)
    const resetRequest = useRef<AbortController | null>(null)
    function restartReset() {
        resetRequest.current?.abort()
        resetRequest.current = null
        setResetStep("request")
        setResetLoading(false)
        setResetError(null)
        setResetNotice(null)
        setResetOtp("")
        setResetPassword("")
        setResetConfirmPassword("")
    }
    function closeReset() {
        restartReset()
        setShowReset(false)
        setResetEmail("")
    }

    useEffect(() => {
        if (!showReset) return
        const dialog = resetDialogRef.current
        if (!dialog) return
        dialog.scrollTop = 0
        const field = dialog.querySelector<HTMLElement>("input, button")
        field?.focus({ preventScroll: true })
    }, [showReset, resetStep, resetDialogRef])

    useEffect(() => {
        if (resetError) resetDialogRef.current?.scrollTo?.({ top: 0 })
    }, [resetError, resetDialogRef])

    // Spec v2 §19.1: the passkey is the FIRST option wherever the browser can
    // do WebAuthn. Identifier-first — the challenge is scoped to the account
    // the email names — so the button asks for the email when it is empty.
    // Hidden again once the deployment answers PASSKEYS_DISABLED.
    const [passkeyState, setPasskeyState] = useState<"idle" | "working" | "hidden">("idle")
    const [passkeyNotice, setPasskeyNotice] = useState<Notice | null>(null)
    // Decided after mount: the server renders no button, so the first client
    // paint matches the HTML and the button appears only where WebAuthn exists.
    const [webAuthnAvailable, setWebAuthnAvailable] = useState(false)
    useEffect(() => { setWebAuthnAvailable("PublicKeyCredential" in window) }, [])

    /**
     * On the admin host a customer's or an advisor's session has nowhere to go,
     * so it ends here instead of lingering behind a form that never opens.
     * Local scope: their sessions in the app are not this page's to close.
     */
    const keepAdminSession = async () => {
        const supabase = createClient()
        const { data } = await supabase.auth.getUser()
        if (claimHoldsAdmin(sessionRoleClaim(data.user))) return true
        await supabase.auth.signOut({ scope: "local" })
        return false
    }

    const passkeySignIn = async () => {
        const identifier = email.trim()
        if (!identifier || !identifierRef.current?.validity.valid) {
            setTab("email")
            setPasskeyNotice("passkeyNeedsEmail")
            identifierRef.current?.focus()
            return
        }
        setPasskeyState("working")
        setPasskeyNotice(null)
        try {
            const options = await fetch("/api/auth/passkeys/login/options", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: identifier }),
            })
            if (options.status === 404) {
                const payload = await options.json().catch(() => null)
                if (payload?.error?.code === "PASSKEYS_DISABLED") { setPasskeyState("hidden"); return }
                setPasskeyNotice("passkeyUnavailable")
                setPasskeyState("idle")
                return
            }
            if (!options.ok) throw new Error(`options ${options.status}`)
            const { data } = await options.json()
            const assertion = await startAuthentication({ optionsJSON: data })
            const verify = await fetch("/api/auth/passkeys/login/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: identifier, response: assertion }),
            })
            if (!verify.ok) throw new Error(`verify ${verify.status}`)
            const { data: session } = await verify.json()
            if (adminOnly && !(await keepAdminSession())) {
                setPasskeyNotice("adminOnly")
                setPasskeyState("idle")
                return
            }
            rememberIdentifier(identifier)
            // "" when unusable, so the server-chosen route below takes over.
            router.refresh()
            router.push(adminOnly ? adminDestination(callbackUrl) : callbackUrl || session?.redirectTo || "/dashboard")
        } catch {
            setPasskeyNotice("passkeyFailed")
            setPasskeyState("idle")
        }
    }

    /**
     * Remember-this-device: a successful sign-in stores the identifier (see
     * `pw_quick_identifier` below), so prefill it and put the cursor in the
     * password field. This is the honest half of what used to be a fake
     * "Biometric / PIN" unlock — that block never authenticated anything, it just
     * called this same prefill.
     */
    useEffect(() => {
        if (typeof window === "undefined") return
        let saved: string | null
        try {
            saved = window.localStorage.getItem("pw_quick_identifier")
        } catch {
            return
        }
        if (!saved) return
        // The admin login has no phone field to put a number in.
        if (adminOnly && !isLikelyEmail(saved)) return
        if (isLikelyEmail(saved)) {
            setTab("email")
            setEmail(saved)
        } else {
            setTab("phone")
            setPhone(saved)
        }
    }, [adminOnly])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setShowResend(false)
        setResendMessage(null)
        setLoading(true)

        const identifier = tab === "email" ? email.trim() : phone.trim()
        if (!identifier || !password) {
            // The banner alone said "fill in all the fields" without saying
            // WHICH — submitting with only the password missing produced the
            // same sentence as submitting empty, and no control was marked
            // invalid. Both sibling forms already name the failing field, so
            // sign-in was the odd one out (WCAG 3.3.1).
            const invalid = { identifier: !identifier, password: !password }
            setFieldErrors(invalid)
            setError("fillAllFields")
            setLoading(false)
            ;(invalid.identifier ? identifierRef.current : pwdRef.current)?.focus()
            return
        }
        setFieldErrors({ identifier: false, password: false })
        const supabase = createClient()

        try {
            const resolved = resolveAuthEmailIdentifier(identifier)
            const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: resolved.email, password })
            if (signInError) {
                // Never surface signInError.message raw: it is English on a
                // Greek-default product, and on a network failure
                // (AuthRetryableFetchError comes back through this same
                // return) it contains the Supabase project hostname —
                // infrastructure detail a visitor should never see. Map the
                // stable error code to localized copy and fall back generic.
                if (signInError.message.toLowerCase().includes("confirm")) {
                    setError("accountNotVerified")
                    setShowResend(true)
                } else if (signInError.code === "invalid_credentials") {
                    setError("invalidCredentials")
                } else if (signInError.code === "over_request_rate_limit") {
                    setError("tooManyRequests")
                } else {
                    setError("signInFailed")
                }
                return
            }

            if (adminOnly && !(await keepAdminSession())) {
                setError("adminOnly")
                return
            }

            if (typeof window !== "undefined") {
                rememberIdentifier(identifier)
            }
            // The browser talks to the auth server directly, so our server has
            // not seen this sign-in. The owner's security activity needs it.
            const { recordSignIn } = await import("../actions")
            await recordSignIn().catch(() => {})

            const roleRoute = getPostLoginRedirectByRole(String(data.user?.user_metadata?.role || ""))
            router.refresh()
            router.push(adminOnly ? adminDestination(callbackUrl) : callbackUrl || roleRoute)
        } catch {
            setError("signInFailed")
        } finally {
            setLoading(false)
        }
    }

    const resendVerification = async () => {
        setResending(true)
        setResendMessage(null)
        try {
            const identifier = tab === "email" ? email.trim() : phone.trim()
            const { resendVerificationEmail } = await import("../actions")
            const resolved = resolveAuthEmailIdentifier(identifier)
            const result = await resendVerificationEmail(resolved.email, language)
            setResendMessage(result.success ? copy.verificationEmailSent : (result.error || t.errors.somethingWentWrong))
        } catch {
            setResendMessage(t.errors.somethingWentWrong)
        } finally {
            setResending(false)
        }
    }

    // The API's `message` is Greek in every branch — rendering it verbatim put
    // Greek rejections inside the English dialog (and the old English literals
    // "OTP error"/"OTP sent" would leak the other way). `code` is the contract;
    // copy stays bilingual on this side.
    const otpCopyForCode = (code: string | undefined, fallback: Notice): Notice => {
        switch (code) {
            case "otp_sent": return "otpSentIfExists"
            case "otp_invalid": return "otpInvalid"
            case "otp_expired": return "otpExpired"
            case "invalid_request": return "otpRequestFailed"
            case "otp_send_failed": return "otpRequestFailed"
            case "service_unavailable": return "resetUnavailable"
            case "password_updated": return "passwordUpdated"
            case "account_not_found": return "resetFailed"
            case "update_failed": return "resetFailed"
            // An account nobody has completed is finished through the emailed
            // link, which asks for the terms (lib/auth/account-claim.ts).
            case "claim_link_sent": return "claimLinkSent"
            default: return fallback
        }
    }

    const requestOtp = async () => {
        if (resetLoading) return
        const request = new AbortController()
        resetRequest.current = request
        setResetLoading(true); setResetError(null); setResetNotice(null)
        try {
            const response = await fetch("/api/auth/reset-password", {
                signal: request.signal,
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "request_otp", email: resetEmail.trim(), language: locale }),
            })
            if (response.status === 429) { setResetError("tooManyRequests"); return }
            const payload = await response.json()
            if (request.signal.aborted) return
            if (!response.ok || !payload.success) { setResetError(otpCopyForCode(payload.code, "otpRequestFailed")); return }
            setResetNotice(otpCopyForCode(payload.code, "otpSentIfExists"))
            setResetStep("verify")
        } catch {
            if (!request.signal.aborted) setResetError("otpRequestFailed")
        } finally {
            if (!request.signal.aborted) setResetLoading(false)
        }
    }

    const submitReset = async () => {
        if (resetLoading) return
        setResetError(null); setResetNotice(null)
        if (resetOtp.length !== 6) { setResetError("otpInvalid"); return }
        if (resetPassword.length < 8) { setResetError("passwordMinLength"); return }
        if (resetPassword !== resetConfirmPassword) { setResetError("passwordsDoNotMatch"); return }
        const request = new AbortController()
        resetRequest.current = request
        setResetLoading(true)
        try {
            const response = await fetch("/api/auth/reset-password", {
                signal: request.signal,
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reset_with_otp", email: resetEmail.trim(), otp: resetOtp.trim(), password: resetPassword, language: locale }),
            })
            if (response.status === 429) { setResetError("tooManyRequests"); return }
            const payload = await response.json()
            if (request.signal.aborted) return
            if (!response.ok || !payload.success) { setResetError(otpCopyForCode(payload.code, "resetFailed")); return }
            setResetOtp("")
            setResetPassword("")
            setResetConfirmPassword("")
            setEmail(resetEmail.trim())
            setTab("email")
            setPassword("")
            setResetStep("success")
        } catch {
            if (!request.signal.aborted) setResetError("resetFailed")
        } finally {
            if (!request.signal.aborted) setResetLoading(false)
        }
    }

    const inputBase = AUTH_INPUT_CLASS
    // A social round trip can create an account; the admin login never does.
    const hasSocial = !adminOnly && liveProvidersFor(audience).length > 0

    return (
        <AuthShell homeLink={!adminOnly} panel={adminOnly ? undefined : <TrustPanel variant={audience} />}>
            <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary">{adminOnly ? copy.adminTitle : t.auth.welcomeBack}</h1>
            <p className="mt-g-3 text-g-body text-fg-secondary">{adminOnly ? copy.adminSubtitle : callbackUrl.startsWith("/invite/") ? copy.signInToAccept : forAgents ? presentationCopy[locale].professionalTitle : copy.signInToContinue}</p>

            {/* The same buttons as signup — «Συνέχεια με …» serves both, which
                is the point (brief §2.3). No terms line here: signing in is
                not accepting anything new. */}
            {hasSocial && (
                <div className="mt-g-6">
                    <SocialAuthRow role={audience} locale={locale} next={callbackUrl || (forAgents ? "/dashboard/agent" : "/")} />
                    <AuthDivider label={locale === "el" ? "ή" : "or"} />
                </div>
            )}

                <div className={hasSocial ? "" : "mt-g-6"}>

                    {/* Error */}
                    {error && (
                        <div role="alert" className={`mb-g-4 ${AUTH_NOTICE_GAP_CLASS}`}>
                            <AlertCircle aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                            {copy[error]}
                        </div>
                    )}
                    {showResend && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={resendVerification}
                            loading={resending}
                            className="mb-g-4 w-full"
                        >
                            {resending ? copy.sending : copy.resendVerification}
                        </Button>
                    )}
                    {resendMessage && <p role="status" className="mb-g-4 text-g-body-sm text-fg-secondary">{resendMessage}</p>}

                    {passkeysEnabled && tab === "email" && webAuthnAvailable && passkeyState !== "hidden" && (
                        <div className="mb-g-4">
                            <Button type="button" size="lg" loading={passkeyState === "working"} onClick={passkeySignIn} className="w-full">
                                {passkeyState !== "working" && <KeyRound aria-hidden className="size-4" />}
                                {copy.passkeyButton}
                            </Button>
                            {passkeyNotice && <p role="status" className="mt-g-2 text-g-caption text-fg-secondary">{copy[passkeyNotice]}</p>}
                            <p className="mt-g-2 text-center text-g-caption text-fg-secondary">{copy.passkeyOrPassword}</p>
                        </div>
                    )}

                    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-g-4">
                        {/* Email / Phone toggle */}
                        {/* The identifier switch — a segmented control on the
                            sunken surface, the same control the app uses for a
                            view switch. Green is the screen's one action. */}
                        {!adminOnly && <div className="flex gap-1 rounded-g-pill bg-surface-sunken p-1">
                            {(["email", "phone"] as const).map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    aria-pressed={tab === option}
                                    onClick={() => setTab(option)}
                                    className={`min-h-11 flex-1 rounded-g-pill text-g-body-sm font-semibold transition-colors ${
                                        tab === option ? "bg-surface-raised text-fg-primary shadow-sm" : "text-fg-secondary hover:text-fg-primary"
                                    } ${AUTH_FOCUS_CLASS}`}
                                >
                                    {option === "email" ? "Email" : copy.phoneTab}
                                </button>
                            ))}
                        </div>}

                        {/* Identifier field */}
                        {/* id + htmlFor, like the password field below. Without
                            them these two inputs had no programmatic label at
                            all: their accessible name fell back to the
                            placeholder ("name@example.com"), so a voice-control
                            user asking for "Email" matched nothing and the
                            visible label was not clickable (WCAG 1.3.1, 2.5.3). */}
                        {tab === "email" ? (
                            <div>
                                <label htmlFor="signin-email" className="mb-g-2 block text-sm font-semibold text-fg-primary">Email</label>
                                <div className="relative">
                                    <Mail className="pointer-events-none absolute left-4 top-4 size-4 text-fg-secondary" />
                                    <input id="signin-email" ref={identifierRef} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={fieldErrors.identifier || undefined} aria-describedby={fieldErrors.identifier ? "signin-identifier-error" : undefined} className={`${inputBase} pl-11`} placeholder="name@example.com" />
                                </div>
                                <FormError id="signin-identifier-error">{fieldErrors.identifier ? copy.fieldRequired : null}</FormError>
                            </div>
                        ) : (
                            <div>
                                <label htmlFor="signin-phone" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.phonePlaceholder}</label>
                                <div className="relative">
                                    <Phone className="pointer-events-none absolute left-4 top-4 size-4 text-fg-secondary" />
                                    <input id="signin-phone" ref={identifierRef} type="tel" autoComplete="username" required value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={fieldErrors.identifier || undefined} aria-describedby={fieldErrors.identifier ? "signin-identifier-error" : undefined} className={`${inputBase} pl-11`} placeholder="+30 69X XXX XXXX" />
                                </div>
                                <FormError id="signin-identifier-error">{fieldErrors.identifier ? copy.fieldRequired : null}</FormError>
                            </div>
                        )}

                        {/* Password */}
                        <div>
                            <label htmlFor="signin-password" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.passwordLabel}</label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-4 top-4 size-4 text-fg-secondary" />
                                <input id="signin-password" ref={pwdRef} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={fieldErrors.password || undefined} aria-describedby={fieldErrors.password ? "signin-password-error" : undefined} placeholder="••••••••" className={`${inputBase} pl-11`} />
                            </div>
                            <FormError id="signin-password-error">{fieldErrors.password ? copy.fieldRequired : null}</FormError>
                        </div>

                        {/* Forgot password */}
                        <div className="flex justify-end">
                            <button type="button" aria-haspopup="dialog" onClick={event => {
                                // WebKit can leave the preceding input focused on a pointer click.
                                event.currentTarget.focus({ preventScroll: true })
                                restartReset()
                                setResetEmail(email)
                                setShowReset(true)
                            }} className={cn(AUTH_LINK_CLASS, "min-h-11 text-g-caption")}>
                                {copy.forgotPassword}
                            </button>
                        </div>

                        {/* Submit */}
                        <Button type="submit" size="lg" loading={loading} className="w-full">
                            {!loading && <ArrowRight aria-hidden className="size-4" />}
                            {loading ? copy.signingIn : t.auth.signIn}
                        </Button>
                    </form>

                    {/* A "Biometric / PIN" quick-unlock block used to sit here. It was
                        NOT biometric authentication: the "Biometric" button only
                        pre-filled the saved email/phone into the form, and the whole
                        block was gated on localStorage keys (`biometric_registered`,
                        `pw_quick_pin_hash`) that NOTHING in the codebase ever writes —
                        so it was unreachable dead UI that, if ever reached, would have
                        imitated an auth factor the product does not implement. On a
                        sign-in page for an insurance product that is a trust claim we
                        cannot back, so it is removed rather than restyled. Reintroduce
                        only with real WebAuthn. */}

                    {/* Trust badge */}
                    <div className="mt-g-4 flex items-center gap-g-3 rounded-g-md bg-surface-sunken px-g-4 py-g-3">
                        <Lock aria-hidden className="size-4 flex-shrink-0 text-fg-brand" />
                        <div className="min-w-0 flex-1">
                            <p className="text-g-caption font-semibold text-fg-primary">{copy.encryptionTitle}</p>
                            <p className="text-g-caption text-fg-secondary">{copy.encryptionSubtitle}</p>
                        </div>
                        <span className="flex-shrink-0 rounded-g-pill bg-state-covered-fill px-g-2 py-g-1 text-g-caption font-semibold text-state-covered">GDPR</span>
                    </div>

                    {/* Sign up link */}
                    {!adminOnly && <p className="mt-g-5 text-center text-g-body-sm text-fg-secondary">
                        {copy.noAccountYet}{" "}
                        <Link href={authHref(forAgents ? "/auth/signup/agent" : "/auth/signup", locale)} className={AUTH_LINK_CLASS}>
                            {copy.createAccount}
                        </Link>
                    </p>}
                </div>

            {/* Reset password modal */}
            {showReset && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-g-4 backdrop-blur-sm">
                    <div ref={resetDialogRef} role="dialog" aria-modal="true" aria-labelledby={resetTitleId} tabIndex={-1} className="max-h-[calc(100dvh-2rem)] w-full max-w-[400px] overflow-y-auto overscroll-contain rounded-g-lg border border-border-subtle bg-surface-raised p-g-4 sm:p-g-6 shadow-[0_24px_64px_rgba(0,0,0,0.12)]">
                        <h2 id={resetTitleId} className="mb-g-1 text-g-body-lg font-semibold text-fg-primary">
                            {copy.resetTitle}
                        </h2>
                        {resetStep !== "success" && (
                            <p className="mb-g-4 text-g-body-sm text-fg-secondary">
                                {resetStep === "request" ? copy.resetStepRequest : copy.resetStepVerify}
                            </p>
                        )}

                        {resetError && <p role="alert" className={`mb-g-3 ${AUTH_NOTICE_GAP_CLASS}`}>{copy[resetError]}</p>}
                        {resetNotice && <p role="status" className={`mb-g-3 ${AUTH_NOTICE_COVERED_CLASS}`}>{copy[resetNotice]}</p>}

                        {/* Every field in this dialog was placeholder-only: no
                            <label>, no aria-label, so each one's accessible
                            name was its own hint text, which disappears the
                            moment you type. Visible labels, like the form
                            behind the dialog. */}
                        {resetStep === "request" && (
                            <form className="flex flex-col gap-g-3" onSubmit={event => { event.preventDefault(); void requestOtp() }}>
                                <div>
                                    <label htmlFor="reset-email" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.resetEmailLabel}</label>
                                    <input id="reset-email" type="email" required autoComplete="email" disabled={resetLoading} value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} placeholder="name@example.com" className={inputBase} />
                                </div>
                                <Button type="submit" size="lg" loading={resetLoading} className="w-full">
                                    {resetLoading ? copy.sending : copy.sendOtp}
                                </Button>
                            </form>
                        )}

                        {resetStep === "verify" && (
                            <form className="flex flex-col gap-g-3" onSubmit={event => { event.preventDefault(); void submitReset() }}>
                                <div>
                                    <label htmlFor="reset-otp" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.otpLabel}</label>
                                    <input id="reset-otp" type="text" inputMode="numeric" required autoComplete="one-time-code" disabled={resetLoading} maxLength={6} value={resetOtp} onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ""))} placeholder={locale === "el" ? "6 ψηφία" : "6 digits"} className={inputBase} />
                                </div>
                                <div>
                                    <label htmlFor="reset-new-password" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.newPassword}</label>
                                    <input id="reset-new-password" type="password" autoComplete="new-password" required disabled={resetLoading} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder={copy.newPassword} className={inputBase} />
                                </div>
                                <div>
                                    <label htmlFor="reset-confirm-password" className="mb-g-2 block text-sm font-semibold text-fg-primary">{copy.confirmPassword}</label>
                                    <input id="reset-confirm-password" type="password" autoComplete="new-password" required disabled={resetLoading} value={resetConfirmPassword} onChange={(e) => setResetConfirmPassword(e.target.value)} placeholder={copy.confirmPassword} className={inputBase} />
                                </div>
                                <Button type="submit" size="lg" loading={resetLoading} className="w-full">
                                    {resetLoading ? copy.processing : copy.verifyAndReset}
                                </Button>
                            </form>
                        )}

                        {resetStep === "verify" && (
                            <button type="button" disabled={resetLoading} onClick={restartReset} className={cn(AUTH_LINK_CLASS, "mt-g-2 min-h-11 w-full")}>
                                {copy.requestAnotherCode}
                            </button>
                        )}

                        {resetStep === "success" && (
                            <div role="status" className={`mb-g-3 ${AUTH_NOTICE_COVERED_CLASS}`}>
                                <ShieldCheck aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                                {copy.passwordUpdated}
                            </div>
                        )}

                        <Button type="button" variant="secondary" onClick={closeReset} className="mt-g-3 w-full">
                            {copy.closeLabel}
                        </Button>
                    </div>
                </div>
            )}
        </AuthShell>
    )
}
