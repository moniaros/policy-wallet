"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { SettingRow } from "@/components/settings/SettingRow"
import { trialCopy } from "@/components/monetization/TrialNotice"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { cancelSubscription, resumeSubscription } from "@/app/(protected)/account/actions"
import type { PlanSubscription } from "@/app/(protected)/account/data"
import { formatDate } from "@/lib/i18n/format"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"

/**
 * Stop a renewal, or turn it back on: one row, one confirmation. The wallet
 * plan and the professional plan share it, so what a customer can do with a
 * contract does not depend on which one they bought.
 */
export function RenewalControl({ subscription, id = "renewal", consumer = true, stopConsequence }: {
    subscription: PlanSubscription
    id?: string
    /** The 14-day withdrawal right is a consumer's. An advisor buying for work is not told they have it. */
    consumer?: boolean
    /** What the free plan will mean for this particular customer. */
    stopConsequence?: string | null
}) {
    const { t, language } = useLanguage()
    const router = useRouter()
    const copy = t.settings.plan
    const [open, setOpen] = useState(false)

    const { rate, autoRenew, currentPeriodEnd } = subscription
    const canResume = subscription.resumable && !autoRenew && new Date(currentPeriodEnd).getTime() > Date.now()
    if (!autoRenew && !canResume) return null

    const date = formatDate(currentPeriodEnd, language, { day: "numeric", month: "long", year: "numeric" })
    const stopNote = rate?.trial ? trialCopy[language].cancel : copy.cancelDesc

    const run = async (action: typeof cancelSubscription, done: string) => {
        setOpen(false)
        const result = await action(subscription.id)
        if ("error" in result && result.error) {
            // Stripe refused: never report a change that did not happen.
            toast.error(result.error)
            return
        }
        toast.success(done)
        router.refresh()
    }

    if (!autoRenew) return (
        <>
            <SettingRow
                label={copy.resumeCta}
                hint={copy.resumeDesc.replace("{date}", date)}
                action={
                    <button type="button" id={id} onClick={() => setOpen(true)} className="pw-soft-button">
                        {copy.resumeCta}
                    </button>
                }
            />
            <ConfirmDialog
                open={open}
                onOpenChange={setOpen}
                title={copy.resumeConfirmTitle}
                description={(rate ? copy.resumeConfirmBody : copy.resumeConfirmBodyNoPrice)
                    .replace("{date}", date)
                    .replace("{price}", rate ? `${formatPlanPrice(rate.amountEur, language)} ${rate.period === "annual" ? copy.perYear : copy.perMonth}` : "")}
                confirmLabel={copy.resumeCta}
                cancelLabel={copy.resumeKeepOff}
                onConfirm={() => run(resumeSubscription, copy.resumed)}
            />
        </>
    )

    return (
        <>
            <SettingRow
                label={copy.cancelCta}
                hint={stopNote}
                action={
                    <button type="button" id={id} onClick={() => setOpen(true)} className="pw-soft-button text-status-danger">
                        {copy.cancelCta}
                    </button>
                }
            />
            <ConfirmDialog
                open={open}
                onOpenChange={setOpen}
                destructive
                title={t.billing.cancelConfirmTitle}
                description={rate?.trial ? trialCopy[language].cancel : consumer ? t.billing.cancelConfirmBody : copy.cancelDesc}
                consequences={[
                    ...(rate?.trial ? [trialCopy[language].avoid] : consumer ? [copy.cancelDesc] : []),
                    ...(stopConsequence ? [stopConsequence] : []),
                ]}
                confirmLabel={t.billing.cancelConfirmCta}
                // «Cancel» beside «Cancel renewal» could mean either choice.
                cancelLabel={t.billing.cancelKeepCta}
                onConfirm={() => run(cancelSubscription, t.settings.autoRenewalDisabled)}
            />
        </>
    )
}
