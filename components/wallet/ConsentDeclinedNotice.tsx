"use client"

import Link from "next/link"
import { useLanguage } from "@/contexts/LanguageContext"

/**
 * What happens after «Όχι τώρα» to AI reading. The window used to close on an
 * unchanged form whose only button reopened it, so a person who did not want AI
 * had no visible way to add a policy.
 */
export function ConsentDeclinedNotice() {
    const { t } = useLanguage()
    return (
        <div role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-body-sm text-foreground">
            <p>{t.common.aiConsentDeclined}</p>
            <Link href="/wallet/add?method=manual" className="pw-soft-button mt-3 w-full sm:w-auto">{t.wallet.manualEntry}</Link>
        </div>
    )
}
