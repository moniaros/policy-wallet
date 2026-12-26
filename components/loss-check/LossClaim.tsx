"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { claimLossFigures } from "@/app/(protected)/protection/claim-loss-figures"
import { useLanguage } from "@/contexts/LanguageContext"
import { lossClaimCopy } from "@/lib/i18n/loss-band"
import { clearLossFigures, readLossFigures } from "@/lib/loss-check/storage"

/** Moves the amounts of the public loss test into the account on the first page after sign-up, and says where they are. */
export function LossClaim() {
    const router = useRouter()
    const { language } = useLanguage()
    const claiming = useRef(false)

    useEffect(() => {
        if (claiming.current) return
        const figures = readLossFigures()
        if (!figures) return
        claiming.current = true
        void claimLossFigures(figures).then((result) => {
            // Kept in the browser on failure, so the next page tries again.
            if (!result.success) return
            clearLossFigures()
            if (!result.kept) return
            // The test itself was drawn without the amounts and keeps its own state, so
            // it is loaded again; seeing them there says more than a message.
            if (window.location.pathname === "/protection/loss-test") return window.location.reload()
            const copy = lossClaimCopy[language]
            toast.success(copy.kept, { action: { label: copy.open, onClick: () => router.push("/protection/loss-test") }, duration: 12_000 })
        }).catch(() => undefined)
    }, [language, router])

    return null
}
