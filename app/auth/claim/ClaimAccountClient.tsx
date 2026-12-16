"use client"

import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, CheckCircle2, MailCheck } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { AuthShell } from "@/components/auth/AuthShell"
import { TermsCheckbox } from "@/components/auth/TermsCheckbox"
import { AUTH_NOTICE_COVERED_CLASS, AUTH_NOTICE_GAP_CLASS, AUTH_SECONDARY_LINK_CLASS } from "@/components/auth/FormField"
import { Button } from "@/src/design-system"
import { authHref } from "@/lib/seo/locale-links"
import { claimAccountFromSession, signOut } from "../actions"

export function MissingProfile() {
    const { t } = useLanguage()
    return (
        <AuthShell>
            <div className="space-y-5 text-center">
                <p role="alert">{t.auth.claim.missingProfile}</p>
                <form action={signOut}>
                    <Button type="submit" size="lg">{t.auth.claim.sessionSignInLink}</Button>
                </form>
            </div>
        </AuthShell>
    )
}

/**
 * The person completes an advisor-created account (proven address: accept the
 * terms here) or asks for the link that proves it (unproven: the session ends
 * and the link goes to the inbox). See app/auth/claim/page.tsx.
 */
export function ClaimAccountClient({ email, proven }: { email: string; proven: boolean }) {
    const router = useRouter()
    const { language, t } = useLanguage()
    const lang: "el" | "en" = language === "en" ? "en" : "el"
    const copy = t.auth.claim
    const [termsAccepted, setTermsAccepted] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [linkSent, setLinkSent] = useState(false)

    async function onSubmit() {
        setSubmitting(true)
        setError(null)
        const result = await claimAccountFromSession({ termsAccepted: proven ? termsAccepted : undefined, language: lang }).catch(() => null)
        setSubmitting(false)
        if (!result) {
            setError(copy.sessionFailed)
            return
        }
        if (result.success && "redirectTo" in result && result.redirectTo) {
            router.replace(result.redirectTo)
            router.refresh()
            return
        }
        if (result.success && "code" in result && result.code === "LINK_SENT") {
            setLinkSent(true)
            return
        }
        setError("error" in result && result.error ? result.error : copy.sessionFailed)
    }

    return (
        <AuthShell>
            <h1 className="text-g-display-lg font-bold tracking-[-0.01em] text-fg-primary">{copy.sessionTitle}</h1>
            <div className="mt-g-6 flex flex-col gap-g-5">
                {linkSent ? (
                    <div role="status" className={AUTH_NOTICE_COVERED_CLASS}>
                        <MailCheck aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                        <div className="min-w-0">
                            <p className="font-semibold">{copy.pendingTitle}</p>
                            <p className="mt-g-1 break-words">{copy.sessionLinkSentBody.replace("{email}", email)}</p>
                        </div>
                    </div>
                ) : (
                    <>
                        {error ? (
                            <div role="alert" className={AUTH_NOTICE_GAP_CLASS}>
                                <AlertCircle aria-hidden className="mt-0.5 size-4 flex-shrink-0" />
                                <span>{error}</span>
                            </div>
                        ) : null}
                        <p className="break-words text-g-body text-fg-secondary">
                            {(proven ? copy.sessionProvenBody : copy.sessionUnprovenBody).replace("{email}", email)}
                        </p>
                        {proven ? (
                            <TermsCheckbox
                                locale={lang}
                                inputProps={{ checked: termsAccepted, onChange: (event) => setTermsAccepted(event.target.checked) }}
                            />
                        ) : null}
                        <Button type="button" size="lg" loading={submitting} disabled={proven && !termsAccepted} className="w-full" onClick={onSubmit}>
                            {proven ? (
                                <>
                                    <CheckCircle2 aria-hidden className="size-4" />
                                    {copy.sessionProvenCta}
                                </>
                            ) : (
                                copy.sessionUnprovenCta
                            )}
                        </Button>
                    </>
                )}
                {linkSent ? (
                    <Link href={authHref("/auth/signin", lang)} className={AUTH_SECONDARY_LINK_CLASS}>
                        {copy.sessionSignInLink}
                    </Link>
                ) : (
                    // Still signed in here, and the proxy sends a signed-in
                    // visitor away from /auth/signin — so this signs out first.
                    <form action={signOut}>
                        <button type="submit" className={AUTH_SECONDARY_LINK_CLASS}>
                            {copy.sessionSignInLink}
                        </button>
                    </form>
                )}
            </div>
        </AuthShell>
    )
}
