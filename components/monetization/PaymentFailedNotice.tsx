import Link from "next/link"
import { Alert } from "@/components/ui/Alert"
import type { LatestContract } from "@/lib/billing/latest-contract"
import { getTranslations } from "@/lib/i18n"

/** On both home screens: a paused plan explains itself where the missing features are noticed. */
export function PaymentFailedNotice({ contract, language, className }: {
    contract: LatestContract | null
    language: "el" | "en"
    className?: string
}) {
    if (contract?.status !== "past_due") return null
    const copy = getTranslations(language).settings.plan
    return (
        <Alert
            variant="warning"
            title={copy.paymentFailedTitle}
            className={className}
            action={<Link href="/account/plan" className="inline-flex min-h-11 items-center font-semibold underline">{copy.updateCard}</Link>}
        >
            {copy.paymentFailedBody.replace("{plan}", contract.planName)}
        </Alert>
    )
}
