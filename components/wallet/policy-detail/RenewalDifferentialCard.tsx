import { GitCompareArrows } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { formatCurrency } from "@/lib/i18n/format"
import type { PolicyholderComparison } from "@/lib/wallet/renewal-compare"
import { Comparison } from "./RenewalComparison"

export function RenewalDifferentialCard({ comparison, policyId, title }: {
    comparison: PolicyholderComparison
    policyId: string
    title: string
}) {
    const { language } = useLanguage()
    const { delta, after } = comparison
    return (
        <div className="pw-subcard min-w-0 space-y-3 p-3 text-sm sm:p-4" data-fact="policy.renewalDifferential" data-fact-subject={policyId}>
            <h3 className="flex items-center gap-2 font-semibold text-foreground">
                <GitCompareArrows className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {title}
            </h3>
            {delta !== null && after?.currency && (
                <p className="flex flex-wrap justify-between gap-2">
                    {reviewCopy[language].delta}
                    <strong className="tabular-nums">{delta > 0 ? "+" : ""}{formatCurrency(delta, language, { currency: after.currency, decimals: 2 })}</strong>
                </p>
            )}
            <Comparison comparison={comparison} policyId={policyId} />
        </div>
    )
}
