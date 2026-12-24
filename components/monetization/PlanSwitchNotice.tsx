import { Alert } from "@/components/ui/Alert"
import type { PlanBeingReplaced } from "@/lib/billing/plan-switch"
import { getTranslations } from "@/lib/i18n"

/** On the screens that sell a plan to somebody who already has one: what happens to the plan they are on. */
export function PlanSwitchNotice({ current, language, className }: {
    current: PlanBeingReplaced
    language: "el" | "en"
    className?: string
}) {
    if (!current) return null
    const copy = getTranslations(language).billing
    return (
        <Alert variant="info" className={className}>
            {(current.trial ? copy.switchFromTrial : copy.switchFromPaid).replace("{plan}", current.planName)}
        </Alert>
    )
}
