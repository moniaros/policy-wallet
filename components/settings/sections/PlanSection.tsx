"use client"

import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { TrialNotice, trialCopy } from "@/components/monetization/TrialNotice"
import { carriedPlanAdditions, planOverlapLine } from "@/lib/pricing/public-pricing-content"
import { BASIC_REMINDER_LABEL, LADDER_LABEL } from "@/lib/renewals/reminder-copy"
import { siteConfig } from "@/lib/seo/site"
import { withdrawalCopy } from "@/lib/billing/withdrawal-copy"
import { WithdrawalForm } from "./WithdrawalForm"
import { PlanContact } from "@/components/monetization/PlanContact"
import { PlanOpening } from "@/components/monetization/PlanOpening"
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, CreditCard, ExternalLink, Gauge, Loader2, Receipt, Smartphone } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { SettingsSection, SettingsRowList } from "@/components/settings/SettingsSection"
import { SettingRow } from "@/components/settings/SettingRow"
import { UsageMeter } from "@/components/monetization/UsageMeter"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { Alert } from "@/components/ui/Alert"
import {
    cancelSubscription,
    createBillingPortalSession,
    resumeSubscription,
    upgradeSubscription,
} from "@/app/(protected)/account/actions"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import type { PlanData } from "@/app/(protected)/account/data"
import type { EntitlementLimits } from "@/types/subscription-entitlements"
import { resolveLocale } from "@/lib/i18n/format"
import { usePlanFacts } from "@/components/monetization/PlanFactsProvider"
import { checkoutUnavailableSentence, isCheckoutUnavailable } from "@/lib/pricing/checkout-unavailable-copy"

/**
 * Plan, usage and billing.
 *
 * Replaces the Overview and Billing tabs. Both of them rendered tables that
 * cannot fill: `Invoice` and `PaymentMethod` rows are written nowhere outside
 * the seed, so the invoice table and the saved-card panel were permanently
 * empty, and "add a payment method" led nowhere. Invoices and cards genuinely
 * live in the payment provider's portal, and that is now what this says.
 */

type FeatureKey = keyof typeof FEATURE_ORDER

const FEATURE_ORDER = {
    interactiveQA: 1,
    portfolioGapView: 2,
    advancedAnalytics: 3,
    agentCollaboration: 4,
    analysisComparison: 5,
    savingsReportExport: 6,
} as const

export function PlanSection({ data, showWithdrawal = false }: { data: PlanData; showWithdrawal?: boolean }) {
    const { t, language } = useLanguage()
    const router = useRouter()
    const copy = t.settings.plan

    const [cancelOpen, setCancelOpen] = useState(false)
    const [resumeOpen, setResumeOpen] = useState(false)
    const [busy, setBusy] = useState<null | "portal" | "upgrade">(null)
    // Can this deployment take money? The server's answer through the plan
    // facts, or the door's refusal if it came back anyway. Either way the buy
    // buttons give way to the pricing card's sentence (journeys audit A2).
    const { checkout, facts } = usePlanFacts()
    const [checkoutRefused, setCheckoutRefused] = useState(false)
    const canBuy = checkout.available && !checkoutRefused
    const unavailableSentence = checkoutUnavailableSentence(checkout.reason, language)

    const locale = resolveLocale(language)
    const formatDate = (iso: string) =>
        new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })
    const formatPrice = (eur: number) => formatPlanPrice(eur, language)
    const formatCount = (value: number) => new Intl.NumberFormat(locale).format(value)

    // The store owns a RevenueCat subscription — we can neither change nor
    // cancel it, and saying otherwise would send the customer in a circle.
    const storeManaged = data.subscription?.provider === "revenue_cat"
    const rate = data.subscription?.rate
    const trial = rate?.trial
    const willRenew = Boolean(data.subscription?.autoRenew)
    const periodEnded = Boolean(
        data.subscription && new Date(data.subscription.currentPeriodEnd).getTime() < Date.now()
    )

    const featureList = (limits: EntitlementLimits): string[] => {
        const lines: string[] = []

        if (limits.policies === null) lines.push(copy.features.policiesUnlimited)
        else if (limits.policies === 1) lines.push(copy.features.policiesOne)
        else lines.push(`${formatCount(limits.policies)} ${copy.features.policiesMany}`)

        lines.push((limits.notifications ? LADDER_LABEL : BASIC_REMINDER_LABEL)[language])

        for (const key of Object.keys(FEATURE_ORDER) as FeatureKey[]) {
            if (limits[key]) lines.push(copy.features[key])
        }
        return lines
    }

    // Sold on the pricing cards, but not one of the plan's limits, so it has no line of its own above.
    const overlap = data.plan && planOverlapLine(data.plan.id, language, facts?.policyholder?.plans)
    const included = [...featureList(data.limits), ...(overlap ? [overlap] : [])]
    const additions = data.upgradeTarget
        ? carriedPlanAdditions(data.upgradeTarget.id, language, facts?.policyholder?.plans, data.tier)
        : []

    const handleUpgrade = async () => {
        if (!data.upgradeTarget) return
        setBusy("upgrade")
        trackJourneyEvent("plan_selected", {
            plan: data.upgradeTarget.id,
            billing_period: data.upgradeTarget.billing,
            screen: "settings_plan",
        })
        const result = await upgradeSubscription(data.upgradeTarget.id, data.upgradeTarget.billing, "/account/plan")
        if ("url" in result && result.url) {
            window.location.href = result.url
            return
        }
        setBusy(null)
        if (isCheckoutUnavailable(result)) {
            setCheckoutRefused(true)
            return
        }
        toast.error(("error" in result && result.error) || t.errors.somethingWentWrong)
    }

    const handlePortal = async () => {
        setBusy("portal")
        const result = await createBillingPortalSession()
        if ("url" in result && result.url) {
            window.location.href = result.url
            return
        }
        setBusy(null)
        toast.error(copy.portalFailed)
    }

    const handleCancel = async () => {
        setCancelOpen(false)
        if (!data.subscription) return
        const result = await cancelSubscription(data.subscription.id)
        if ("error" in result && result.error) {
            // Stripe refused — never report a cancellation that did not happen.
            toast.error(result.error)
            return
        }
        toast.success(t.settings.autoRenewalDisabled)
        router.refresh()
    }

    const canResume = Boolean(data.isPaid && data.subscription?.resumable && !willRenew && !periodEnded)

    const handleResume = async () => {
        setResumeOpen(false)
        if (!data.subscription) return
        const result = await resumeSubscription(data.subscription.id)
        if ("error" in result && result.error) {
            toast.error(result.error)
            return
        }
        toast.success(copy.resumed)
        router.refresh()
    }

    const withdrawal = data.withdrawal ? (
        <WithdrawalForm details={data.withdrawal} language={language} initiallyOpen={showWithdrawal} />
    ) : showWithdrawal ? (
        <p id="withdrawal" className="pw-subcard p-4 text-sm">
            {withdrawalCopy[language].noContract}{" "}
            <a className="underline" href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>
        </p>
    ) : null

    return (
        <>
            {showWithdrawal && withdrawal}
            <SettingsSection icon={CreditCard} title={copy.currentTitle} description={periodEnded && !willRenew ? copy.currentDescEnded : copy.currentDesc}>
                {data.paymentFailedPlan && (
                    <Alert variant="warning" title={copy.paymentFailedTitle} className="mb-4">
                        <p>{copy.paymentFailedBody.replace("{plan}", data.paymentFailedPlan)}</p>
                        {data.hasBillingAccount && (
                            <button type="button" onClick={handlePortal} disabled={busy !== null} className="mt-2 min-h-11 font-semibold underline disabled:opacity-60">
                                {copy.openPortal}
                            </button>
                        )}
                    </Alert>
                )}
                <div className="pw-subcard p-4">
                    <p className="flex flex-wrap items-center gap-2 text-h3 font-semibold tracking-tight text-foreground">
                        {/* The Free row is named in English; every other surface translates it. */}
                        {data.plan && data.plan.id !== "ph-free" ? data.plan.displayName : copy.free}
                        {periodEnded && !willRenew && (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-caption font-semibold text-muted-foreground">
                                {copy.endedBadge}
                            </span>
                        )}
                    </p>
                    {/* No price on a plan that has ended — a price beside an
                        ended period reads as a charge that is still running. */}
                    {rate && trial && <TrialNotice rate={{ ...rate, trial }} language={language} />}
                    {!trial && !(periodEnded && !willRenew) && (!data.isPaid || rate) && (
                        <p className="mt-1 text-sm text-muted-foreground">
                            {rate
                                ? `${formatPrice(rate.amountEur)} ${rate.period === "annual" ? copy.perYear : copy.perMonth}`
                                : copy.freeForever}
                        </p>
                    )}

                    {/* A cancelled subscription must never read "renews on": the
                        date is the same, the promise is the opposite. Gated on
                        isPaid because a free account carries a placeholder
                        subscription row with a period end. */}
                    {!trial && data.subscription && data.isPaid && (
                        <p className="mt-3 text-caption text-muted-foreground">
                            {willRenew && periodEnded ? (
                                // A renewal promised for a day already gone is
                                // false; say what is recorded and stop there.
                                t.billing.renewalDatePassed.replace("{date}", formatDate(data.subscription.currentPeriodEnd))
                            ) : willRenew ? (
                                <>
                                    {t.billing.renewsOn} {formatDate(data.subscription.currentPeriodEnd)}
                                </>
                            ) : periodEnded ? (
                                // A period end already in the past must read as
                                // ended — «λήγει στις 28 Αυγούστου» on 3 September
                                // is a statement the reader can check and find false.
                                <>
                                    {copy.endedOn} {formatDate(data.subscription.currentPeriodEnd)}.{" "}
                                    {copy.endedOnNote}
                                </>
                            ) : (
                                <>
                                    {t.billing.endsOn} {formatDate(data.subscription.currentPeriodEnd)}.{" "}
                                    {copy.endsOnNote}
                                </>
                            )}
                        </p>
                    )}
                </div>

                <h3 className="mt-5 text-caption font-semibold text-muted-foreground">{periodEnded && !willRenew ? copy.includedPastTitle : copy.includedTitle}</h3>
                <ul className="mt-2 space-y-2">
                    {included.map((line) => (
                        <li key={line} className="flex items-start gap-2 text-sm text-foreground/80">
                            <Check
                                aria-hidden="true"
                                className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-mint"
                            />
                            <span>{line}</span>
                        </li>
                    ))}
                </ul>

                {data.upgradeTarget && (
                    <div className="pw-subcard mt-5 p-4">
                        <p className="text-sm font-semibold text-foreground">
                            {copy.upgradeAddsTitle} {data.upgradeTarget.displayName}
                        </p>
                        <p className="mt-1 text-caption text-muted-foreground">
                            {data.upgradeTarget.billing === "annual"
                                ? `${formatPrice(data.upgradeTarget.annualEur)} ${copy.perYear}`
                                : `${formatPrice(data.upgradeTarget.monthlyEur)} ${copy.perMonth}`} · {copy.upgradeHint}
                        </p>
                        {additions.length > 0 && (
                            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                                {additions.map(line => <li key={line}>{line}</li>)}
                            </ul>
                        )}
                        {canBuy ? (
                            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                                <button
                                    type="button"
                                    onClick={handleUpgrade}
                                    disabled={busy !== null || storeManaged}
                                    className="pw-primary-button pw-btn-sm disabled:opacity-60"
                                >
                                    {busy === "upgrade" && (
                                        <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                                    )}
                                    {copy.upgradeTo} {data.upgradeTarget.displayName}
                                </button>
                                <Link href="/upgrade" className="pw-soft-button">
                                    {copy.upgradeCta}
                                </Link>
                            </div>
                        ) : (
                            <div
                                data-checkout-unavailable={checkout.reason ?? "refused"}
                                className="mt-3 rounded-xl border border-border bg-muted/40 px-3 py-2 text-caption leading-snug text-muted-foreground"
                            >
                                {unavailableSentence}
                                <Link href="/upgrade" className="mt-2 block font-semibold underline">
                                    {copy.upgradeCta}
                                </Link>
                                <PlanOpening language={language} plan={data.upgradeTarget.displayName} planId={data.upgradeTarget.id} billing={data.upgradeTarget.billing} />
                            </div>
                        )}
                    </div>
                )}
            </SettingsSection>

            <SettingsSection icon={Gauge} title={copy.usageTitle}>
                <div className="space-y-5">
                    <UsageMeter
                        label={copy.storedPolicies}
                        used={data.usage.policiesStored}
                        limit={data.usage.policiesLimit}
                        unlimitedLabel={copy.policiesUnlimited}
                        hint={
                            data.usage.policiesLimit === null
                                ? undefined
                                : !canBuy || !data.upgradeTarget
                                    ? data.usage.policiesStored >= data.usage.policiesLimit ? copy.storedPoliciesFull : undefined
                                    : data.usage.policiesStored > data.usage.policiesLimit
                                        ? copy.storedPoliciesOver
                                        : data.usage.policiesStored === data.usage.policiesLimit
                                        ? copy.storedPoliciesFullUpgrade
                                        : copy.storedPoliciesHint
                        }
                    />

                    {/* The count of analyses this month — shown only where it can be non-zero:
                        a plan with a monthly analysis limit (used / limit) or one that runs the
                        deep analysis (Family). On Free/Plus the row could only ever read 0 and
                        would imply an allowance. Never "unlimited". (PW-CONTENT-02) */}
                    {(data.usage.analysesLimit !== null || data.usage.hasAiBudget) && (
                        <SettingRow
                            label={copy.analyses}
                            value={
                                data.usage.analysesLimit === null
                                    ? formatCount(data.usage.analysesThisMonth)
                                    : `${formatCount(data.usage.analysesThisMonth)} / ${formatCount(data.usage.analysesLimit)}`
                            }
                            hint={copy.analysesUsed}
                        />
                    )}

                </div>
            </SettingsSection>

            <SettingsSection icon={Receipt} title={copy.billingTitle} description={copy.billingDesc}>
                {storeManaged ? (
                    <Alert variant="info" title={t.settings.plan.billingTitle}>
                        <span className="inline-flex items-start gap-2">
                            <Smartphone aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                            {copy.storeManaged}
                        </span>
                    </Alert>
                ) : (
                    <SettingsRowList>
                        <SettingRow
                            label={copy.billingTitle}
                            value={data.hasBillingAccount ? undefined : copy.portalUnavailable}
                            muted={!data.hasBillingAccount}
                            action={
                                data.hasBillingAccount ? (
                                    <button
                                        type="button"
                                        onClick={handlePortal}
                                        disabled={busy !== null}
                                        className="pw-soft-button disabled:opacity-60"
                                    >
                                        {busy === "portal" ? (
                                            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                                        )}
                                        {copy.openPortal}
                                    </button>
                                ) : undefined
                            }
                        />

                        {!trial && rate?.period === "monthly" && willRenew && data.plan && (
                            <SettingRow
                                label={copy.switchToAnnual}
                                value={`${formatPrice(data.plan.annualEur)} ${copy.perYear}`}
                                hint={canBuy ? copy.switchToAnnualDesc : unavailableSentence}
                                action={<PlanContact language={language} plan={data.plan.displayName} billing="annual" />}
                            />
                        )}

                        {data.isPaid && willRenew && (
                            <SettingRow
                                label={copy.cancelCta}
                                hint={trial ? trialCopy[language].cancel : copy.cancelDesc}
                                action={
                                    <button
                                        type="button"
                                        id="renewal"
                                        onClick={() => setCancelOpen(true)}
                                        className="pw-soft-button text-status-danger"
                                    >
                                        {copy.cancelCta}
                                    </button>
                                }
                            />
                        )}

                        {canResume && data.subscription && (
                            <SettingRow
                                label={copy.resumeCta}
                                hint={copy.resumeDesc.replace("{date}", formatDate(data.subscription.currentPeriodEnd))}
                                action={
                                    <button type="button" id="renewal" onClick={() => setResumeOpen(true)} className="pw-soft-button">
                                        {copy.resumeCta}
                                    </button>
                                }
                            />
                        )}
                    </SettingsRowList>
                )}
                {!showWithdrawal && withdrawal}
            </SettingsSection>

            {canResume && data.subscription && (
                <ConfirmDialog
                    open={resumeOpen}
                    onOpenChange={setResumeOpen}
                    title={copy.resumeConfirmTitle}
                    description={(rate ? copy.resumeConfirmBody : copy.resumeConfirmBodyNoPrice)
                        .replace("{date}", formatDate(data.subscription.currentPeriodEnd))
                        .replace("{price}", rate ? `${formatPrice(rate.amountEur)} ${rate.period === "annual" ? copy.perYear : copy.perMonth}` : "")}
                    confirmLabel={copy.resumeCta}
                    cancelLabel={copy.resumeKeepOff}
                    onConfirm={handleResume}
                />
            )}
            <ConfirmDialog
                open={cancelOpen}
                onOpenChange={setCancelOpen}
                destructive
                title={t.billing.cancelConfirmTitle}
                description={trial ? trialCopy[language].cancel : t.billing.cancelConfirmBody}
                consequences={[trial ? trialCopy[language].avoid : copy.cancelDesc]}
                confirmLabel={t.billing.cancelConfirmCta}
                // «Cancel» beside «Cancel renewal» could mean either choice.
                cancelLabel={t.billing.cancelKeepCta}
                onConfirm={handleCancel}
            />
        </>
    )
}
