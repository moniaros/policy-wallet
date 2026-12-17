import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { subscriptionCopy } from "@/lib/subscription-copy"

/** Compare the chargeable cent amounts, including after an admin price edit. */
export function AnnualCostNotice({ monthly, annual, language }: {
    monthly: number
    annual: number
    language: "el" | "en"
}) {
    const twelveMonths = Math.round(monthly * 100) * 12
    if (Math.round(annual * 100) <= twelveMonths) return null
    return (
        <p className="my-2 text-sm font-medium">
            {subscriptionCopy.features.monthlyCostsLess[language]} ({formatPlanPrice(twelveMonths / 100, language)})
        </p>
    )
}
