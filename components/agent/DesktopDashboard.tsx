"use client"

import React from "react"
import {
    Users,
    Calendar,
    CheckCircle2,
    AlertCircle,
    Activity,
    UserPlus,
    FileText,
} from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatRelativeDate } from "@/lib/agent/format"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { ActionQueueCard } from "./ActionQueueCard"
import { AgentKpiStrip } from "./AgentKpiStrip"
import { RevenuePulse } from "./RevenuePulse"
import { PortfolioHealth } from "./PortfolioHealth"
import { ClientListGrouped } from "./ClientCard"
import { AgentPlanGate } from "./AgentPlanGate"
import { CrossSellCard } from "./CrossSellCard"
import type {
    ActionQueueItem,
    AgentDashboardData,
} from "./types"
import type { AgentTier } from "@/types/subscription-entitlements"

const DASH_COPY = {
    newClient: { el: "Νέος πελάτης", en: "New Client" },
    revenuePulse: { el: "Παλμός εσόδων", en: "Revenue Pulse" },
    clients: { el: "Πελάτες", en: "Clients" },
    recentActivity: { el: "Πρόσφατη δραστηριότητα", en: "Recent Activity" },
    newPolicy: { el: "Νέο ασφαλιστήριο", en: "New Policy" },
} as const

const pick = (pair: { el: string; en: string }, language: string) =>
    language === "el" ? pair.el : pair.en

interface DesktopDashboardProps {
    data: AgentDashboardData
    recentActivity: Array<{
        id: string
        type: string
        customerName: string
        timestamp: string
        details: string
    }>
    agentTier: AgentTier
    agentName?: string
    onActionQueueItem: (item: ActionQueueItem) => void
    onCompleteTask?: (taskId: string) => Promise<void>
    onClientClick: (clientId: string) => void
    onInviteCustomer: () => void
    onQuickAdd?: (type: "client" | "policy" | "document_request") => void
    isLoading?: boolean
}

const ACTIVITY_ICONS: Record<string, React.ElementType> = {
    policy_added: CheckCircle2,
    customer_invited: Users,
    renewal_completed: Calendar,
    claim_filed: AlertCircle,
}

/** The feed glyph's tone is a status token — never a palette literal. */
const ACTIVITY_COLORS: Record<string, string> = {
    policy_added: "text-status-success",
    customer_invited: "text-primary",
    renewal_completed: "text-muted-foreground",
    claim_filed: "text-status-warning",
}

/**
 * The advisor's home, on the app's page grammar (Direction A, 2026-09-03): the
 * page header (a greeting as the h1, the queue count as the subtitle, the one
 * primary action), the KPI strip as fact tiles, and every section a `.pw-card`
 * with the one card head — chip · sentence-case title · meta. The old header
 * band (a blurred white strip with a green icon box and a black-weight
 * greeting) and the three hand-rolled bordered cards are gone; the canvas and
 * the shell's rail are the only chrome.
 */
export function DesktopDashboard({
    data,
    recentActivity,
    agentTier,
    agentName,
    onActionQueueItem,
    onCompleteTask,
    onClientClick,
    onInviteCustomer,
    onQuickAdd,
    isLoading,
}: DesktopDashboardProps) {
    const { language, t } = useLanguage()

    const greeting = getGreeting(language)

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page-wide space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* Header — who this is for, what is pending, the one action. */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-h3 font-semibold tracking-tight text-foreground">
                            {greeting}{agentName ? `, ${agentName}` : ""}
                        </h1>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                            {data.actionQueue.length === 0
                                ? t.agentDashboard.noPendingItems
                                : data.actionQueue.length === 1
                                  ? t.agentDashboard.oneItemNeedsAttention
                                  : t.agentDashboard.itemsNeedAttention.replace("{count}", String(data.actionQueue.length))}
                        </p>
                    </div>
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                        {onQuickAdd && (
                            <button type="button" onClick={() => onQuickAdd("policy")} className="pw-soft-button flex-1 whitespace-nowrap sm:flex-none">
                                <FileText className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                                {pick(DASH_COPY.newPolicy, language)}
                            </button>
                        )}
                        <button type="button" onClick={onInviteCustomer} className="pw-primary-button flex-1 whitespace-nowrap sm:flex-none">
                            <UserPlus className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                            {pick(DASH_COPY.newClient, language)}
                        </button>
                    </div>
                </div>

                {/* Two columns that each run at their own height: the work on the
                    left (what to do, then who it is about), the numbers on the
                    right. Paired rows left a hole under whichever was shorter. */}
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                    <div className="min-w-0 space-y-4 lg:col-span-7">
                        <ActionQueueCard
                            items={data.actionQueue}
                            revenueAtRisk={data.revenueAtRiskTotal}
                            onAction={onActionQueueItem}
                            onCompleteTask={onCompleteTask}
                            isLoading={isLoading}
                            gapsSummary={data.gapsSummary}
                            onGapClientClick={onClientClick}
                            hasClients={data.portfolioHealth.totalClients > 0}
                            onInviteClient={onInviteCustomer}
                        />
                        <div className="pw-card pw-pad">
                            <CardHead icon={Users} title={pick(DASH_COPY.clients, language)} />
                            <div className="mt-4">
                                <ClientListGrouped
                                    clients={data.clientsByUrgency}
                                    onClientClick={onClientClick}
                                    onInviteClient={onInviteCustomer}
                                    isLoading={isLoading}
                                />
                            </div>
                        </div>
                    </div>
                    <div className="min-w-0 space-y-4 lg:col-span-5">
                        <AgentPlanGate
                            currentTier={agentTier}
                            requiredTier="agent_starter"
                            featureLabel={pick(DASH_COPY.revenuePulse, language)}
                        >
                            <RevenuePulse
                                metrics={data.revenue}
                                isLoading={isLoading}
                                isPipelineGated={agentTier === "agent_free" || agentTier === "agent_starter"}
                            />
                        </AgentPlanGate>
                        <PortfolioHealth
                            health={data.portfolioHealth}
                            isLoading={isLoading}
                        />
                        {/* Cross-sell opportunities (Pro+). Data is withheld
                            server-side for below-Pro tiers; the gate blurs the
                            empty card and shows the upgrade prompt. */}
                        <AgentPlanGate
                            currentTier={agentTier}
                            requiredTier="agent_pro"
                            featureLabel={t.agentDashboard.crossSell}
                        >
                            <CrossSellCard
                                items={data.crossSellOpportunities}
                                onClientClick={onClientClick}
                            />
                        </AgentPlanGate>

                        {/* Activity Feed */}
                        <div className="pw-card pw-pad">
                            <CardHead icon={Activity} title={pick(DASH_COPY.recentActivity, language)} />
                            <div className="mt-4 space-y-3">
                                {recentActivity.length === 0 && (
                                    <p className="py-4 text-center text-caption text-muted-foreground">
                                        {t.agentUi.noRecentActivity}
                                    </p>
                                )}
                                {recentActivity.slice(0, 5).map((activity) => {
                                    const Icon = ACTIVITY_ICONS[activity.type] || Activity
                                    const color = ACTIVITY_COLORS[activity.type] || "text-muted-foreground"
                                    return (
                                        <div key={activity.id} className="flex items-start gap-3">
                                            <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg bg-muted" aria-hidden="true">
                                                <Icon className={`h-3.5 w-3.5 ${color}`} />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold text-foreground">
                                                    {activity.customerName}
                                                </p>
                                                <p className="truncate text-caption text-muted-foreground">
                                                    {activity.details}
                                                </p>
                                                <p className="mt-0.5 text-caption text-muted-foreground">
                                                    {formatRelativeDate(activity.timestamp, language)}
                                                </p>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {data.portalStats && <AgentKpiStrip stats={data.portalStats} />}
            </div>
        </div>
    )
}

// ── Greeting helper ──────────────────────────────────────────────────

function getGreeting(language: string): string {
    const hour = new Date().getHours()
    if (language === "el") {
        if (hour < 12) return "Καλημέρα"
        if (hour < 18) return "Καλό απόγευμα"
        return "Καλό βράδυ"
    }
    if (hour < 12) return "Good morning"
    if (hour < 18) return "Good afternoon"
    return "Good evening"
}
