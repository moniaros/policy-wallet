"use client"

import { useState } from "react"
import Link from "next/link"
import { BriefcaseBusiness, Receipt } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { SettingsRowList, SettingsSection } from "@/components/settings/SettingsSection"
import { SettingRow } from "@/components/settings/SettingRow"
import { UsageMeter } from "@/components/monetization/UsageMeter"
import { Alert } from "@/components/ui/Alert"
import { createBillingPortalSession } from "@/app/(protected)/account/actions"
import type { AgentPlanData } from "@/app/(protected)/account/data"
import { TrialNotice, trialCopy } from "@/components/monetization/TrialNotice"
import { RenewalControl } from "./RenewalControl"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { agentTierLabel } from "@/lib/agent/plan-label"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"
import { formatDate } from "@/lib/i18n/format"

/**
 * The professional plan, for someone working as an agent.
 *
 * This page showed them the consumer wallet's Free plan («1 ασφαλιστήριο στο
 * πορτοφόλι σας») and offered to upgrade it to Plus, while the plan that decides
 * how many clients they can have appeared nowhere under Subscription and billing.
 */
export function AgentPlanSection({ data }: { data: AgentPlanData }) {
    const { t, language } = useLanguage()
    const copy = agentWorkspaceCopy[language]
    const [opening, setOpening] = useState(false)
    const { subscription } = data
    const rate = subscription?.rate

    // The same date is a promise before it arrives and false after it: a page that
    // says «ανανεώνεται» about a day last summer can be checked and found wrong.
    const renewalLine = (() => {
        if (!subscription) return null
        const date = formatDate(subscription.currentPeriodEnd, language, { day: "numeric", month: "long", year: "numeric" })
        if (new Date(subscription.currentPeriodEnd).getTime() < Date.now()) return t.billing.renewalDatePassed.replace("{date}", date)
        return subscription.autoRenew ? `${t.billing.renewsOn} ${date}` : `${t.billing.endsOn} ${date}. ${t.settings.plan.endsOnNote}`
    })()

    const openPortal = async () => {
        setOpening(true)
        const result = await createBillingPortalSession()
        if ("url" in result && result.url) {
            window.location.href = result.url
            return
        }
        setOpening(false)
        toast.error(t.settings.plan.portalFailed)
    }

    return (
        <>
            <SettingsSection icon={BriefcaseBusiness} title={copy.planTitle} description={copy.planDesc}>
                {data.paymentFailed && (
                    <Alert variant="warning" title={t.settings.plan.paymentFailedTitle} className="mb-4">
                        {copy.planPaymentFailed}
                        {data.hasBillingAccount && (
                            <button type="button" onClick={openPortal} disabled={opening} className="mt-2 block min-h-11 font-semibold underline disabled:opacity-60">
                                {t.settings.plan.openPortal}
                            </button>
                        )}
                    </Alert>
                )}
                <div className="pw-subcard p-4">
                    <p className="text-h3 font-semibold tracking-tight text-foreground">{agentTierLabel(data.tier, language)}</p>
                    {rate?.trial ? <TrialNotice rate={{ ...rate, trial: rate.trial }} language={language} /> : rate && (
                        <p className="mt-1 text-sm text-foreground">
                            {formatPlanPrice(rate.amountEur, language)} {trialCopy[language][rate.period]}
                        </p>
                    )}
                    <p className="mt-1 text-sm text-muted-foreground">
                        {!rate?.trial && (renewalLine ?? (!data.isPaid && t.settings.plan.freeForever))}
                    </p>
                </div>
                <div className="mt-5">
                    <UsageMeter
                        label={copy.planClients}
                        used={data.customers}
                        limit={data.maxCustomers}
                        unlimitedLabel={copy.planUnlimitedClients}
                    />
                </div>
                <SettingsRowList>
                    <SettingRow
                        label={copy.planAnalyses}
                        value={data.analysesPerMonth === null ? copy.planUnlimited : String(data.analysesPerMonth)}
                    />
                </SettingsRowList>
                <Link href="/agent/pricing" className="pw-soft-button mt-4">
                    {copy.planCompare}
                </Link>
            </SettingsSection>

            <SettingsSection icon={Receipt} title={t.settings.plan.billingTitle} description={t.settings.plan.billingDesc}>
                {data.hasBillingAccount ? (
                    <button type="button" onClick={openPortal} disabled={opening} className="pw-soft-button disabled:opacity-60">
                        {t.settings.plan.openPortal}
                    </button>
                ) : (
                    <p className="text-sm text-muted-foreground">{t.settings.plan.portalUnavailable}</p>
                )}
                {subscription?.provider === "stripe" && (
                    <div className="mt-3 border-t border-border">
                        <RenewalControl consumer={false} subscription={subscription} id={data.hasPersonalPlan ? "agent-renewal" : "renewal"} />
                    </div>
                )}
            </SettingsSection>
        </>
    )
}
