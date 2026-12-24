import { TrialReminder } from "./TrialReminder"
import Link from "next/link"
import type { TrialRate } from "@/lib/billing/subscription-rate"
import { formatDateTime, type FormatLanguage } from "@/lib/i18n/format"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"

export const trialCopy = {
    en: {
        until: "Free trial ends",
        annual: "a year",
        monthly: "a month",
        then: "Then",
        avoid: "Stop renewal before the trial ends to avoid the charge.",
        stopped: "Renewal is off. Your trial will end without a subscription charge.",
        manage: "Manage trial and renewal",
        cancel: "You’ll keep access until the trial ends. Your paid subscription won’t start.",
    },
    el: {
        until: "Η δωρεάν δοκιμή λήγει στις",
        annual: "τον χρόνο",
        monthly: "τον μήνα",
        then: "Μετά",
        avoid: "Για να μη χρεωθείτε, διακόψτε την ανανέωση πριν λήξει η δοκιμή.",
        stopped: "Η αυτόματη ανανέωση είναι ανενεργή. Η δοκιμή θα λήξει χωρίς χρέωση συνδρομής.",
        manage: "Διαχείριση δοκιμής και ανανέωσης",
        cancel: "Διατηρείτε την πρόσβαση μέχρι να λήξει η δοκιμή. Η συνδρομή με χρέωση δεν θα ξεκινήσει.",
    },
}

export function TrialNotice({ rate, language, showManage = false }: {
    rate: TrialRate
    language: FormatLanguage
    showManage?: boolean
}) {
    const copy = trialCopy[language]
    const { endsAt, renewing } = rate.trial
    const deadline = formatDateTime(endsAt, language, { day: "numeric", month: "long", timeZoneName: "short" })
    return (
        <div className="mt-3 rounded-xl bg-primary-soft p-3 text-start text-sm leading-relaxed text-foreground">
            <p className="font-semibold">{copy.until} <time dateTime={endsAt}>{deadline}</time></p>
            <p className="mt-1">
                {renewing
                    ? <>{copy.then} <strong>{formatPlanPrice(rate.amountEur, language)} {copy[rate.period]}</strong>. {copy.avoid}</>
                    : copy.stopped}
            </p>
            {renewing && <TrialReminder language={language} endsAt={endsAt} />}
            {showManage && (
                <Link href={renewing ? "/account/plan#renewal" : "/account/plan"} className="mt-1 inline-flex min-h-11 items-center font-semibold text-primary underline dark:text-mint">
                    {copy.manage}
                </Link>
            )}
        </div>
    )
}
