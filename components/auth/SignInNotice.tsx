"use client"

import { useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"

/**
 * Says, once, what a sign-in changed (`?notice=…`, set by /auth/callback):
 * a password that no longer works, or an account that kept its own role. It
 * stays until dismissed, because one of the two takes a password away.
 */
export function SignInNotice() {
    const params = useSearchParams()
    const pathname = usePathname()
    const router = useRouter()
    const { t } = useLanguage()
    const notice = params.get("notice")

    useEffect(() => {
        const text =
            notice === "access_reset" ? t.auth.notices.accessReset
            : notice === "oauth_role_mismatch" ? t.auth.notices.roleMismatch
            : null
        if (!text) return
        toast.message(text, { id: `sign-in-notice-${notice}`, duration: Infinity, closeButton: true })
        const rest = new URLSearchParams(params)
        rest.delete("notice")
        router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false })
    }, [notice, params, pathname, router, t])

    return null
}
