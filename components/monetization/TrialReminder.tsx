"use client"

import { useEffect, useState } from "react"
import { walletReviewCopy } from "@/lib/i18n/wallet-review"
import type { Language } from "@/lib/i18n/types"
import { trialReviewFile, trialReviewTime } from "@/lib/wallet/review-tools"
import { saveCalendar } from "@/lib/wallet/save-calendar"

const copy = {
    en: {
        download: "Download calendar reminder for 48 hours before the trial ends",
        title: "Review PolicyWallet trial",
        detail: "Check the trial end date and renewal settings in your account.",
    },
    el: {
        download: "Λήψη υπενθύμισης ημερολογίου για 48 ώρες πριν λήξει η δοκιμή",
        title: "Έλεγχος δοκιμής PolicyWallet",
        detail: "Ελέγξτε τη λήξη της δοκιμής και τις ρυθμίσεις ανανέωσης στον λογαριασμό σας.",
    },
}

export function TrialReminder({ endsAt, language }: { endsAt: string; language: Language }) {
    const [available, setAvailable] = useState(false)
    const [failed, setFailed] = useState(false)
    const c = copy[language]
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>
        function checkAvailability() {
            const remaining = trialReviewTime(endsAt) - Date.now()
            setAvailable(remaining > 0)
            if (remaining > 0) timer = setTimeout(checkAvailability, Math.min(remaining, 86400000))
        }
        checkAvailability()
        return () => clearTimeout(timer)
    }, [endsAt])

    if (!available) return null
    function download() {
        try {
            saveCalendar(trialReviewFile(endsAt, c.title, c.detail), "policywallet-trial.ics")
            setFailed(false)
        } catch {
            setFailed(true)
        }
    }

    return (
        <div className="mt-2">
            <button type="button" className="min-h-11 text-start font-semibold text-primary underline dark:text-mint" onClick={download}>
                {c.download}
            </button>
            {failed && <p role="alert">{walletReviewCopy[language].failedReminder}</p>}
        </div>
    )
}
