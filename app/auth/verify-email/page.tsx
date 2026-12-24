"use client"

import { useEffect, useRef, useState, Suspense } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import { confirmEmailChange, verifyEmailToken } from "./actions"
import { resendVerificationEmail } from "../actions"
import { Check, Loader2, X } from "lucide-react"
import { trackLandingEvent } from "@/lib/landing/analytics"
import { useLanguage } from "@/contexts/LanguageContext"
import { authHref } from "@/lib/seo/locale-links"
import { AuthShell } from "@/components/auth/AuthShell"
import { AUTH_LINK_CLASS, AUTH_NOTICE_GAP_CLASS, AUTH_PRIMARY_LINK_CLASS } from "@/components/auth/FormField"

/**
 * Utility screen on the single-column AuthShell: the three outcomes share the
 * auth-code-error anatomy — a state disc, a display-md heading, one line of
 * body, one action — on the three-state tokens (covered / gap).
 */
function VerifyEmailContent() {
    const searchParams = useSearchParams()
    const token = searchParams.get("token")
    const email = searchParams.get("email")
    // A new sign-in address (Settings), not the first proof of this one.
    const change = searchParams.get("change") === "1"
    return <VerificationResult key={JSON.stringify([token, email])} token={token} email={email} change={change} />
}

function VerificationResult({ token, email, change }: { token: string | null; email: string | null; change: boolean }) {
    const started = useRef(false)
    const { language, t: dict } = useLanguage()
    // Internal auth links must carry the pinned language; a bare href
    // dropped an English visitor onto the Greek sign-in page.
    const authLocale: "el" | "en" = language === "el" ? "el" : "en"
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const [status, setStatus] = useState<"loading" | "success" | "error">("loading")
    const [message, setMessage] = useState("")
    // An advisor-created row being claimed: the address is now verified and
    // the account is completed by choosing a password (journeys audit A1).
    const [setPasswordPath, setSetPasswordPath] = useState<string | null>(null)
    // A claimed account whose address was never proven: confirmed only from a
    // session that is that account (review of #422, M-3).
    const [signInPath, setSignInPath] = useState<string | null>(null)
    // Used or run out. The account's own session may ask for a new one.
    const [dead, setDead] = useState<{ canResend: boolean } | null>(null)
    const [resend, setResend] = useState<"idle" | "sending" | "sent">("idle")
    const [resendError, setResendError] = useState<string | null>(null)

    useEffect(() => {
        if (!token || !email) {
            setStatus("error")
            setMessage(t("Μη έγκυρος σύνδεσμος επαλήθευσης", "Invalid verification link"))
            return
        }

        // Consume a one-use link once even if React replays the effect.
        if (started.current) return
        started.current = true
        trackLandingEvent("email_verification_viewed", {
            source: "verify_email_page",
            email_domain: email.includes("@") ? email.split("@")[1] : "unknown",
        })

        const confirm = change ? confirmEmailChange : verifyEmailToken
        confirm(token, email, language === "el" ? "el" : "en")
            .then((result) => {
                if (result.success) {
                    if ("setPasswordPath" in result && result.setPasswordPath) setSetPasswordPath(result.setPasswordPath)
                    if ("needsSession" in result && result.needsSession && "signInPath" in result) setSignInPath(result.signInPath)
                    setStatus("success")
                    trackLandingEvent("email_verified", {
                        source: "verify_email_page",
                        email_domain: email.includes("@") ? email.split("@")[1] : "unknown",
                    })
                } else {
                    if ("deadLink" in result && result.deadLink) {
                        setDead({ canResend: "canResend" in result })
                        if ("signInPath" in result && result.signInPath) setSignInPath(result.signInPath)
                    }
                    setStatus("error")
                    setMessage(result.error || t("Η επαλήθευση απέτυχε", "Verification failed"))
                }
            })
            .catch((err) => {
                console.error("Verification error:", err)
                setStatus("error")
                setMessage(t("Παρουσιάστηκε σφάλμα", "An unexpected error occurred"))
            })
    }, [token, email, change, language])

    const sendNewLink = async () => {
        if (!email || resend === "sending") return
        setResend("sending")
        setResendError(null)
        const result = await resendVerificationEmail(email, authLocale).catch(() => null)
        setResend(result?.success ? "sent" : "idle")
        if (!result?.success) setResendError((result && "error" in result && result.error) || t("Παρουσιάστηκε σφάλμα", "An unexpected error occurred"))
    }

    return (
        <AuthShell>
            <div className="text-center">
                {status === "loading" && (
                    <div className="flex flex-col items-center py-g-8">
                        <Loader2 aria-hidden className="mb-g-6 size-12 animate-spin text-fg-brand" />
                        <h1 className="text-g-display-md font-bold text-fg-primary">
                            {t("Επαλήθευση email...", "Verifying your email...")}
                        </h1>
                    </div>
                )}

                {status === "success" && signInPath && (
                    <div className="py-g-2" data-verify-needs-session>
                        <h1 className="text-g-display-md font-bold text-fg-primary">{change ? dict.auth.emailChange.signInTitle : dict.auth.claim.confirmBySessionTitle}</h1>
                        <p className="mt-g-3 text-g-body text-fg-secondary">{change ? dict.auth.emailChange.signInBody : dict.auth.claim.confirmBySessionBody}</p>
                        <Link href={signInPath} className={`mt-g-8 ${AUTH_PRIMARY_LINK_CLASS}`}>
                            {dict.auth.claim.confirmBySessionSignIn}
                        </Link>
                        {setPasswordPath ? (
                            <Link href={setPasswordPath} className={`mt-g-4 ${AUTH_LINK_CLASS}`}>
                                {dict.auth.claim.confirmBySessionSetPassword}
                            </Link>
                        ) : null}
                    </div>
                )}

                {status === "success" && !signInPath && setPasswordPath && (
                    <div className="py-g-2" data-claim-set-password>
                        <div className="mx-auto mb-g-6 flex size-20 items-center justify-center rounded-g-pill bg-state-covered-fill">
                            <Check aria-hidden className="size-10 text-state-covered" strokeWidth={2.5} />
                        </div>
                        <h1 className="text-g-display-md font-bold text-fg-primary">{dict.auth.claim.verifiedTitle}</h1>
                        <p className="mt-g-3 text-g-body text-fg-secondary">{dict.auth.claim.verifiedBody}</p>
                        <Link href={setPasswordPath} className={`mt-g-8 ${AUTH_PRIMARY_LINK_CLASS}`}>
                            {dict.auth.claim.verifiedCta}
                        </Link>
                    </div>
                )}

                {status === "success" && !signInPath && !setPasswordPath && (
                    <div className="py-g-2">
                        <div className="mx-auto mb-g-6 flex size-20 items-center justify-center rounded-g-pill bg-state-covered-fill">
                            <Check aria-hidden className="size-10 text-state-covered" strokeWidth={2.5} />
                        </div>
                        <h1 className="text-g-display-md font-bold text-fg-primary">
                            {change ? dict.auth.emailChange.doneTitle : t("Το email επαληθεύτηκε!", "Email Verified!")}
                        </h1>
                        <p className="mt-g-3 text-g-body text-fg-secondary">
                            {change
                                ? dict.auth.emailChange.doneBody.replace("{email}", email ?? "")
                                : t("Μπορείτε να συνεχίσετε στο PolicyWallet.", "You can continue to PolicyWallet.")}
                        </p>
                        <Link href={change ? "/account/profile" : "/dashboard"} className={`mt-g-8 ${AUTH_PRIMARY_LINK_CLASS}`}>
                            {change ? dict.auth.emailChange.doneCta : t("Συνέχεια στην εφαρμογή", "Continue to App")}
                        </Link>
                    </div>
                )}

                {status === "error" && dead && (
                    <div className="py-g-2" data-verify-dead-link>
                        <h1 className="text-g-display-md font-bold text-fg-primary">{dict.auth.verifyLink.deadTitle}</h1>
                        <p className="mt-g-3 text-g-body text-fg-secondary [overflow-wrap:anywhere]" role={resend === "sent" ? "status" : undefined}>
                            {(resend === "sent" ? dict.auth.verifyLink.resent : dead.canResend ? dict.auth.verifyLink.resendBody : dict.auth.verifyLink.deadBody).replace("{email}", email ?? "")}
                        </p>
                        {resendError && <p role="alert" className={`mt-g-4 text-left ${AUTH_NOTICE_GAP_CLASS}`}>{resendError}</p>}
                        {dead.canResend ? resend !== "sent" && (
                            <button type="button" onClick={sendNewLink} disabled={resend === "sending"} aria-busy={resend === "sending"} className={`mt-g-8 ${AUTH_PRIMARY_LINK_CLASS}`}>
                                {dict.auth.verifyLink.resendCta}
                            </button>
                        ) : (
                            <Link href={signInPath ?? authHref("/auth/signin", authLocale)} className={`mt-g-8 ${AUTH_PRIMARY_LINK_CLASS}`}>
                                {dict.auth.claim.confirmBySessionSignIn}
                            </Link>
                        )}
                    </div>
                )}

                {status === "error" && !dead && (
                    <div className="py-g-2">
                        <div className="mx-auto mb-g-6 flex size-20 items-center justify-center rounded-g-pill border border-state-gap-border bg-state-gap-fill">
                            <X aria-hidden className="size-10 text-state-gap" strokeWidth={2.5} />
                        </div>
                        <h1 className="text-g-display-md font-bold text-fg-primary">
                            {t("Η επαλήθευση απέτυχε", "Verification Failed")}
                        </h1>
                        <p className="mt-g-3 text-g-body text-fg-secondary">
                            {message}
                        </p>
                        <Link href={authHref("/auth/signin", authLocale)} className={`mt-g-8 ${AUTH_LINK_CLASS}`}>
                            {t("Επιστροφή στη σύνδεση", "Back to Sign In")}
                        </Link>
                    </div>
                )}
            </div>
        </AuthShell>
    )
}

export default function VerifyEmailPage() {
    return (
        <Suspense fallback={<div className="flex min-h-dvh items-center justify-center bg-surface-base"><Loader2 aria-hidden className="size-7 animate-spin text-fg-brand" /></div>}>
            <VerifyEmailContent />
        </Suspense>
    )
}
