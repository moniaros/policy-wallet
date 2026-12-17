"use client"

import { createPortal } from "react-dom"
import { PolicyCapacityNotice } from "./PolicyCapacityNotice"
import type { PolicyCapacity } from "@/lib/wallet/policy-capacity"
import { WalletReview } from "./WalletReview"
import type { PortfolioReview } from "@/lib/wallet/portfolio-review"
import { branchFamilyId } from "@/lib/insurance/taxonomy"
import { PolicyWallet } from "@/components/wallet/PolicyWallet"
import React, { useRef } from "react"
import type { Policy, WalletAssetRow } from "@/components/wallet/types"
import { useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import { isInForceKey, resolvePolicyStatusKey } from "@/lib/wallet/policy-status-view"
import { toast } from "sonner"
import { runPolicyAnalysis } from "@/app/(protected)/wallet/actions"
import { dismissTour } from '@/app/onboarding/actions'
import { BatchUploadModal } from "@/components/wallet/BatchUploadModal"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { DeletePolicyDialog } from "@/components/wallet/DeletePolicy"
import { PolicyComparison } from "@/components/wallet/PolicyComparison"
import { AiConsentModal } from "@/components/ui/AiConsentModal"
import { UpgradeModal } from "@/components/monetization/UpgradeModal"
import { UpgradeTriggerCard } from "@/components/monetization/UpgradeTriggerCard"
import { usePolling } from "@/hooks/usePolling"
import { getOrRegisterServiceWorker } from "@/lib/push/register"
import { policyLabel } from '@/lib/wallet/policy-identity'

interface PolicyWalletClientProps {
    fullCapacity?: PolicyCapacity | null
    review?: PortfolioReview
    initialStatusFilter?: string
    policies: Policy[]
    /** PW-ASSET-01: present only when the `wallet.assets` flag is on. */
    assetRows?: WalletAssetRow[]
    /** `/wallet?view=policies`: open on the flat list. */
    preferPolicyList?: boolean
    user?: {
        id?: string
        name: string
        email?: string
        photoUrl?: string
        isOnline?: boolean
    }
    showTour?: boolean
    tier?: 'free' | 'plus' | 'pro'
}

export function PolicyWalletClient({ fullCapacity, review, initialStatusFilter, policies, assetRows, preferPolicyList = false, user, showTour = false, tier = 'free' }: PolicyWalletClientProps) {
    const router = useRouter()
    const { t, language } = useLanguage()
    const previousStatusesRef = useRef<Map<string, string>>(new Map())
    const announcedRef = useRef<Set<string>>(new Set())
    const [isBatchUploadOpen, setIsBatchUploadOpen] = React.useState(false)
    const [pair, setPair] = React.useState<string[]>([])
    const [isCompareOpen, setIsCompareOpen] = React.useState(false)
    // AI-processing consent: policy awaiting analysis while the consent modal is open
    const [consentPendingPolicyId, setConsentPendingPolicyId] = React.useState<string | null>(null)
    const [analysisUpgradeOpen, setAnalysisUpgradeOpen] = React.useState(false)
    // Policy pending deletion — drives the branded confirm dialog (replaced a
    // native confirm() that had no loading state and ignored the design system).
    const [deletePolicyId, setDeletePolicyId] = React.useState<string | null>(null)

    const runAnalysis = async (policyId: string) => {
        const action = policies.find(p => p.id === policyId)?.analysisAction
        if (typeof action === "object") {
            setAnalysisUpgradeOpen(true)
            return
        }
        if (action === "readOnly" || action === "document") return
        const toastId = toast.loading(t.toast.analysisStarting)
        const result = await runPolicyAnalysis(policyId).catch(() => ({ error: "NETWORK_ERROR" }))
        if (result.error) {
            if (result.error === "AI_CONSENT_REQUIRED") {
                toast.dismiss(toastId)
                setConsentPendingPolicyId(policyId)
                return
            }
            if (result.error === "UPGRADE_REQUIRED") {
                // In-place upgrade modal instead of the generic pricing-page
                // detour — keeps the user in context and offers annual+trial.
                toast.dismiss(toastId)
                setAnalysisUpgradeOpen(true)
                return
            }
            const friendlyError = mapWalletErrorToMessage(result.error, t, "analysis")
            toast.error(friendlyError, { id: toastId })
        } else {
            toast.success(t.toast.analysisStarted, { id: toastId })
        }
    }

    // Check if any LOB has 2+ in-force policies (comparison eligible). The stored
    // status is never recomputed, so `status === 'active'` also matched policies
    // that expired years ago — they were offered up for "comparison" as live cover.
    const comparablePolicies = React.useMemo(
        () => policies.filter((p) => isInForceKey(resolvePolicyStatusKey(p))),
        [policies]
    )
    const hasComparablePolicies = React.useMemo(() => {
        const lobCounts = new Map<string, number>()
        for (const p of comparablePolicies) {
            lobCounts.set(branchFamilyId(p.lineOfBusiness), (lobCounts.get(branchFamilyId(p.lineOfBusiness)) || 0) + 1)
        }
        return [...lobCounts.values()].some(count => count >= 2)
    }, [comparablePolicies])

    const copy = t.wallet.analysisNotifications

    // Spec v2 §18.1: refresh the roadside-numbers card the service worker
    // caches for /offline. Router refreshes preserve the mounted wallet after
    // edits and removals. Ignore polling refreshes with no change to owned rows.
    const cardRevision = policies.filter(p => !p.familyOwnerName)
        .map(p => [p.id, p.lastUpdated].join(":")).sort().join("|")
    React.useEffect(() => {
        const controller = new AbortController()
        const refresh = () => {
            void fetch("/api/v1/me/offline-card", { cache: "no-store", signal: controller.signal }).catch(() => undefined)
        }
        void getOrRegisterServiceWorker().then(registration => {
            if (!registration || controller.signal.aborted) return
            if (navigator.serviceWorker.controller) refresh()
            else navigator.serviceWorker.addEventListener("controllerchange", refresh, { once: true, signal: controller.signal })
        })
        return () => controller.abort()
    }, [cardRevision, language])

    /**
     * Raise the "your analysis finished" notification.
     *
     * Android forbids `new Notification()` outright — Chrome there throws
     * `TypeError: Failed to construct 'Notification': Illegal constructor. Use
     * ServiceWorkerRegistration.showNotification() instead.` (Sentry
     * POLICYWALLET-11, Chrome Mobile on Android 10). So on the platform where
     * most of this product's customers actually are, we asked them to turn
     * notifications on, they granted permission, and then every completed
     * analysis threw instead of telling them. The promise was made and silently
     * broken on exactly the devices it mattered for.
     *
     * The service worker is the supported path, and it is better anyway: the
     * notification survives the tab being closed, and `sw.js` already handles
     * `notificationclick` by focusing an existing tab and navigating it rather
     * than opening a tenth copy of the app.
     *
     * The constructor stays as a fallback for desktop browsers with no service
     * worker registered, wrapped — a notification failing to appear must never
     * take out the poll that renders the wallet.
     */
    // `policyId` is absent when the policy was discarded — there is no page to
    // deep-link to, so the notification lands on the wallet itself.
    const fireBrowserNotification = (title: string, message: string, policyId?: string | null) => {
        if (typeof window === 'undefined' || !('Notification' in window)) return
        if (Notification.permission !== 'granted') return

        const url = policyId ? `/wallet/${policyId}` : '/wallet'

        void (async () => {
            try {
                const registration = await getOrRegisterServiceWorker()
                if (registration?.showNotification) {
                    await registration.showNotification(title, {
                        body: message,
                        icon: '/icons/icon-192x192.png',
                        badge: '/icons/icon-192x192.png',
                        // One notification per policy: a poll that fires twice
                        // should replace, not stack.
                        tag: `analysis:${policyId ?? 'discarded'}`,
                        data: { url },
                    })
                    return
                }

                const notification = new Notification(title, { body: message })
                notification.onclick = () => {
                    window.focus()
                    router.push(url)
                }
            } catch {
                // Every platform refuses this somewhere. The in-app toast has
                // already told them, so there is nothing worth surfacing.
            }
        })()
    }

    // The poll below calls router.refresh(), which yields a new `policies`
    // reference and re-runs this effect every 2–10s. Without this guard the
    // browser-notification prompt toast re-fired on every poll (a fresh copy
    // stacking every few seconds). Fires once per analyzing run; resets when
    // nothing is analyzing so a later upload can prompt again.
    const notifyPromptShownRef = useRef(false)

    const hasAnalyzing = policies.some((p) => p.status === 'analyzing')

    // Backoff + hidden-tab pause now live in the shared hook. This poll calls
    // router.refresh(), which re-runs the whole server tree, so polling a
    // backgrounded phone was pure waste.
    usePolling(() => router.refresh(), { enabled: hasAnalyzing })

    React.useEffect(() => {
        if (!hasAnalyzing) {
            notifyPromptShownRef.current = false
            return
        }

        if (!notifyPromptShownRef.current && 'Notification' in window && Notification.permission === 'default') {
            notifyPromptShownRef.current = true
            toast(copy.inProgress, {
                // Stable id: any residual re-trigger updates this toast in place
                // instead of stacking a new one.
                id: 'analysis-notify-prompt',
                description: copy.notifyPrompt,
                action: {
                    label: copy.notifyMe,
                    onClick: () => {
                        Notification.requestPermission().then((permission) => {
                            if (permission === 'granted') {
                                toast.success(copy.notificationsEnabled)
                            }
                        })
                    },
                },
                duration: 8000,
            })
        }

    }, [hasAnalyzing, copy.inProgress, copy.notifyPrompt, copy.notifyMe, copy.notificationsEnabled])

    React.useEffect(() => {
        const previousStatuses = previousStatusesRef.current
        const currentStatuses = new Map(policies.map((p) => [p.id, p.status]))

        for (const policy of policies) {
            const previousStatus = previousStatuses.get(policy.id)
            if (previousStatus === 'analyzing' && policy.status !== 'analyzing') {
                const key = `${policy.id}-${policy.status}`
                if (announcedRef.current.has(key)) continue
                announcedRef.current.add(key)

                const summary = policyLabel(policy)

                if (policy.status === 'action_needed') {
                    toast.error(copy.failed, {
                        description: copy.failedDesc,
                        action: {
                            label: copy.view,
                            onClick: () => router.push(`/wallet/${policy.id}`),
                        },
                    })
                    fireBrowserNotification(copy.failed, copy.failedDesc, policy.id)
                } else if (policy.status === 'incomplete') {
                    toast.warning(copy.incomplete, {
                        description: copy.incompleteDesc,
                        action: {
                            label: copy.view,
                            onClick: () => router.push(`/wallet/${policy.id}`),
                        },
                    })
                    fireBrowserNotification(copy.incomplete, copy.incompleteDesc, policy.id)
                } else {
                    toast.success(copy.completed, {
                        description: summary,
                        action: {
                            label: copy.view,
                            onClick: () => router.push(`/wallet/${policy.id}`),
                        },
                    })
                    fireBrowserNotification(copy.completed, summary, policy.id)
                }
            }
        }

        const disappearedAnalyzingIds = [...previousStatuses.entries()]
            .filter(([id, status]) => status === 'analyzing' && !currentStatuses.has(id))
            .map(([id]) => id)

        if (disappearedAnalyzingIds.length > 0) {
            fetch('/api/v1/notifications?limit=10')
                .then((res) => (res.ok ? res.json() : null))
                .then((data) => {
                    const notifications = data?.data?.notifications || []
                    // A policy can also disappear because its analysis failed
                    // technically and the upload was discarded. That has to be
                    // announced too — a file the customer uploaded vanishing
                    // with no word is indistinguishable from a broken product.
                    const completion = notifications.find(
                        (n: any) =>
                            (n.event_type === 'policy_analyzed' ||
                                n.event_type === 'policy_merged' ||
                                n.event_type === 'policy_analysis_failed') &&
                            n.related_object_type === 'policy'
                    )
                    if (!completion) return

                    const key = `notif-${completion.id}`
                    if (announcedRef.current.has(key)) return
                    announcedRef.current.add(key)

                    const failed = completion.event_type === 'policy_analysis_failed'
                    const notify = failed ? toast.error : toast.success
                    // A discarded policy has no page left to open.
                    const target = completion.related_object_id

                    notify(completion.title || (failed ? copy.failed : copy.completed), {
                        description: completion.message,
                        ...(target
                            ? {
                                  action: {
                                      label: copy.view,
                                      onClick: () => router.push(`/wallet/${target}`),
                                  },
                              }
                            : {}),
                    })

                    fireBrowserNotification(
                        completion.title || (failed ? copy.failed : copy.completed),
                        completion.message || '',
                        target
                    )
                })
                .catch(() => {
                    // Silent fallback: status update remains visible in wallet.
                })
        }

        previousStatusesRef.current = currentStatuses
    }, [policies, router, copy.completed, copy.failed, copy.failedDesc, copy.view])

    return (
        <div className="pw-page-shell relative">

            <header className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
                <h1 className="pw-holder-title">{t.wallet.title}</h1>
            </header>

            <PolicyWallet
                fullNotice={fullCapacity && <PolicyCapacityNotice capacity={fullCapacity} compact className="mt-2" />}
                reviewPanel={review?.rows.length ? (
                <WalletReview review={review} onFirstReview={showTour ? dismissTour : undefined} compare={hasComparablePolicies ? ids => {
                    setPair(ids)
                    setIsCompareOpen(true)
                } : undefined} />
            ) : hasComparablePolicies && (
                <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
                    <button type="button" className="pw-soft-button" onClick={() => setIsCompareOpen(true)}>
                        {t.wallet.comparePolicies}
                    </button>
                </div>
            )}
                initialStatusFilter={initialStatusFilter}
                policies={policies}
                assetRows={assetRows}
                preferPolicyList={preferPolicyList}
                user={user}
                onViewPolicy={(policyId) => router.push(`/wallet/${policyId}`)}
                onAddManually={() => router.push('/wallet/add?method=manual')}
                onUploadDocument={() => router.push('/wallet/add?method=upload')}
                onBatchUpload={tier === 'free' ? undefined : () => setIsBatchUploadOpen(true)}
                // `/wallet/[id]/share` has never existed — this control 404'd.
                // Found by the dead-link guard V2-P2-03 built, which enumerates
                // routes from the filesystem; nothing else was checking that a
                // button's destination was real. Sharing lives in
                // CollaborationPanel, inside the `#agent` section of the policy
                // page, and calls the sharePolicy action from wallet/actions.
                onShareWithAgent={(policyId) => router.push(`/wallet/${policyId}#agent`)}
                onViewDocuments={(policyId) => router.push(`/wallet/${policyId}?section=documents#documents`)}
                onRunAnalysis={runAnalysis}
                onDeletePolicy={(policyId) => setDeletePolicyId(policyId)}
            />

            {/* The wallet's upgrade trigger. It used to live ONLY in the mobile tree
                (MyPoliciesScreen), so free users on desktop never saw one on /wallet
                at all. With one responsive tree it renders at every width. */}
            {tier === 'pro' && policies.length > 0 && (
                <a href="/api/v1/me/portfolio-report" target="_blank" rel="noopener" className="pw-soft-button inline-flex">
                    {t.wallet.portfolioReport.button}
                </a>
            )}
            {tier === 'free' && !hasAnalyzing && policies.some(p => p.acordData?.extraction) && (
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mt-6">
                    <UpgradeTriggerCard
                        featureKey="full_ai_policy_analysis"
                        triggerSource="wallet_tile"
                        returnTo="/wallet"
                    />
                </div>
            )}

            <DeletePolicyDialog
                policyId={deletePolicyId ?? ''}
                open={deletePolicyId !== null}
                onOpenChange={(o) => { if (!o) setDeletePolicyId(null) }}
            />

            <BatchUploadModal
                isOpen={isBatchUploadOpen}
                onClose={() => setIsBatchUploadOpen(false)}
            />

            <AiConsentModal
                isOpen={consentPendingPolicyId !== null}
                onClose={() => setConsentPendingPolicyId(null)}
                onConsented={() => {
                    const policyId = consentPendingPolicyId
                    setConsentPendingPolicyId(null)
                    if (policyId) runAnalysis(policyId)
                }}
                source="wallet_policy_list"
            />

            {hasComparablePolicies && isCompareOpen && createPortal(
                <PolicyComparison
                    key={pair.join(",")}
                    selectedPolicyIds={pair}
                    policies={comparablePolicies.map(p => ({
                        id: p.id,
                        policyNumber: p.policyNumber,
                        insurerName: p.insurerName,
                        lineOfBusiness: p.lineOfBusiness,
                        status: p.status,
                        startDate: p.startDate,
                        endDate: p.endDate,
                        premiumAmount: p.premiumAmount,
                        premiumCurrency: p.premiumCurrency,
                        acordData: p.acordData as any,
                    }))}
                    isOpen={isCompareOpen}
                    onClose={() => { setIsCompareOpen(false); setPair([]) }}
                />,
                document.body
            )}

            <UpgradeModal
                isOpen={analysisUpgradeOpen}
                onClose={() => setAnalysisUpgradeOpen(false)}
                featureKey="full_ai_policy_analysis"
                triggerSource="wallet_run_analysis"
                returnTo="/wallet"
            />
        </div>
    )
}
