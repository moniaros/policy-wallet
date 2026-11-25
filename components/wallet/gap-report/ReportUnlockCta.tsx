"use client"

import { useState } from "react"
import { Loader2, LockOpen, ShieldCheck } from "lucide-react"
import { toast } from "sonner"

import { trackJourneyEvent } from "@/lib/journey/funnel"
import { useLanguage } from "@/contexts/LanguageContext"
import { usePlanFacts } from "@/components/monetization/PlanFactsProvider"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"

interface ReportUnlockCtaProps {
    policyId: string
    lockedCount: number
    copy: {
        unlockCtaPrefix: string
        unlockCtaSuffix: string
        unlockValueLine: string
        unlockTrust: string
        unlockError: string
    }
}

/**
 * THE one paid CTA of the gap report (id="gap-unlock" is also the anchor the
 * sidebar widget deep-links to). Honest by construction: the locked count is
 * the real remainder, no urgency, no countdown.
 */
export function ReportUnlockCta({ policyId, lockedCount, copy }: ReportUnlockCtaProps) {
    const [starting, setStarting] = useState(false)
    const { language } = useLanguage()
    // A deployment that cannot take money offers no €3 checkout either: the
    // value line stays, the button gives way to the pricing card's sentence
    // (lib/pricing/stripe-mode.ts; journeys audit 2026-11-25, A2).
    const { checkout } = usePlanFacts()
    const [checkoutRefused, setCheckoutRefused] = useState(false)
    const canBuy = checkout.available && !checkoutRefused

    const handleUnlock = async () => {
        if (starting) return
        setStarting(true)
        trackJourneyEvent("upgrade_trigger_clicked", {
            trigger_source: "gap_report_unlock",
            feature_requested: "report_unlock",
        })
        try {
            const response = await fetch(`/api/v1/policies/${policyId}/report-unlock`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ returnTo: `/wallet/${policyId}#review` }),
            })
            const payload = await response.json().catch(() => null)
            if (isCheckoutUnavailable(payload)) {
                setCheckoutRefused(true)
                setStarting(false)
                return
            }
            const checkoutUrl = payload?.data?.checkout_url || payload?.checkout_url
            if (!response.ok || !checkoutUrl) {
                if (payload?.data?.already_unlocked || payload?.already_unlocked) {
                    window.location.reload()
                    return
                }
                toast.error(copy.unlockError)
                setStarting(false)
                return
            }
            window.location.href = checkoutUrl
        } catch {
            toast.error(copy.unlockError)
            setStarting(false)
        }
    }

    return (
        <div
            id="gap-unlock"
            className="scroll-mt-24 rounded-2xl border border-primary/25 bg-primary/5 p-4 dark:border-primary/35 dark:bg-primary/10"
        >
            <p className="text-sm font-bold text-black dark:text-white">{copy.unlockValueLine}</p>
            {canBuy ? (
                <>
                    <button
                        type="button"
                        onClick={handleUnlock}
                        disabled={starting}
                        className="pw-primary-button mt-3 min-h-10 w-full sm:w-auto"
                    >
                        {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />}
                        {copy.unlockCtaPrefix} {lockedCount} {copy.unlockCtaSuffix}
                    </button>
                    <p className="mt-2 flex items-center gap-1.5 text-micro text-black/60 dark:text-white/55">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {copy.unlockTrust}
                    </p>
                </>
            ) : (
                <p
                    data-checkout-unavailable={checkout.reason ?? "refused"}
                    className="mt-3 rounded-xl border border-border bg-muted/40 px-3 py-2 text-caption leading-snug text-muted-foreground"
                >
                    {checkoutUnavailableSentence(checkout.reason, language)}
                </p>
            )}
        </div>
    )
}
