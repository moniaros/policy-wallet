"use client"

import { useEffect } from "react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { SIGN_IN_NOTICE_COOKIE, type SignInNoticeKind } from "@/lib/auth/sign-in-notice"

/** Shows the notice a sign-in left (lib/auth/sign-in-notice.ts), on every page, until it is dismissed. */
export function SignInNotice({ notice }: { notice: SignInNoticeKind | null }) {
    const { t } = useLanguage()

    useEffect(() => {
        if (!notice) return
        toast.message(notice === "access_reset" ? t.auth.notices.accessReset : t.auth.notices.roleMismatch, {
            id: `sign-in-notice-${notice}`,
            duration: Infinity,
            closeButton: true,
            onDismiss: () => { document.cookie = `${SIGN_IN_NOTICE_COOKIE}=; path=/; max-age=0` },
        })
    }, [notice, t])

    return null
}
