"use client"

import React from "react"
import { Shield, AlertTriangle, Users, Plus, Calendar, ArrowUpRight, Handshake } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { EmptyState } from "@/components/ui/EmptyState"
import { useLanguage } from "@/contexts/LanguageContext"
import { branchLabel } from "@/lib/insurance/taxonomy"
import { formatDateShort } from "@/lib/agent/format"
import type { Customer, Policy, Opportunity } from "../types"
import { displayInsurerName } from '@/lib/wallet/policy-identity'

interface ClientOverviewTabProps {
    customer: Customer
    policies: Policy[]
    onShowPolicies?: () => void
    opportunities: Opportunity[]
    onCreateProposal?: (gapId: string) => void
}

export function ClientOverviewTab({
    customer,
    policies,
    onShowPolicies,
    opportunities,
    onCreateProposal,
}: ClientOverviewTabProps) {
    const { language, t } = useLanguage()

    const activePolicies = policies.filter((p) => p.status === "active" || p.status === "expiring_soon")
    const activeLines = [...new Set(activePolicies.map(p => p.lineOfBusiness))]
    // Cover that ended is not absent cover: with policies on file, "none you can
    // see" was untrue and hid the one thing to act on.
    const expiredCount = policies.filter((p) => p.status === "expired").length
    const openOpportunities = opportunities.filter((o) => o.status === "open" || o.status === "contacted")

    return (
        <div className="grid gap-4 lg:grid-cols-3">
            {/* Goal 3 (PW-CONTENT-01, D-C3): the «Δείκτης σχέσης πελάτη» 0–100 card is
                gone. Its inputs were counts; the index was weighted (40/20/20/20),
                thresholded (7/30/90/180 days) and banded into verdict adjectives with
                colours — and it read «Καλή» for a customer whose every policy had
                expired. A number out of a total renders only with its denominator
                and counting basis; this one had neither. */}

            {/* Active Policies Summary */}
            <section className={`pw-card pw-pad ${customer.crossSell ? "lg:col-span-2" : "lg:col-span-3"}`}>
                <CardHead
                    as="h3"
                    icon={Shield}
                    title={t.clientOverview.activePolicies}
                    meta={<span className="tabular-nums">{activePolicies.length}</span>}
                />
                {activePolicies.length === 0 ? (
                    <EmptyState
                        className="!border-0 !bg-transparent px-0 py-6 !shadow-none dark:!bg-transparent"
                        icon={Shield}
                        headline={policies.length > 0 ? t.clientOverview.noneActive : t.emptyStates.overviewPolicies.headline}
                        description={
                            policies.length === 0
                                ? t.emptyStates.overviewPolicies.description
                                : expiredCount === 0
                                  ? t.clientOverview.noneActiveOther
                                  : expiredCount === 1
                                    ? t.clientOverview.expiredOne
                                    : t.clientOverview.expiredMany.replace("{count}", String(expiredCount))
                        }
                        cta={policies.length > 0 && onShowPolicies ? { label: t.clientOverview.showPolicies, onClick: onShowPolicies } : undefined}
                        ctaVariant="soft"
                    />
                ) : (
                    <ul className="mt-4 space-y-2">
                        {activePolicies.map((policy) => (
                            <li
                                key={policy.policyId}
                                className="pw-subcard flex items-center gap-3 p-3"
                            >
                                <span className="pw-card-chip" aria-hidden="true">
                                    <Shield className="h-4 w-4" strokeWidth={1.75} />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-foreground">
                                        {/* Was a hand-kept map of five lines, so anything outside it —
                                        motorbike, truck, renters, pet, liability, legal
                                        expenses, every business line — rendered its raw id
                                        ("motorbike") to the agent. The taxonomy already owns
                                        these labels, in both languages, for the whole
                                        vocabulary. */}
                                        {branchLabel(policy.lineOfBusiness, language === 'el' ? 'el' : 'en')}
                                    </p>
                                    <p className="text-caption text-muted-foreground">
                                        {displayInsurerName(policy.insurerName)}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="flex items-center justify-end gap-1 text-caption text-muted-foreground">
                                        <Calendar className="h-3 w-3" aria-hidden="true" />
                                        {policy.endDate ? formatDateShort(policy.endDate, language) : t.clientOverview.endUnknown}
                                    </p>
                                    {policy.status === "expiring_soon" && (
                                        <span className="mt-1 inline-flex rounded-full bg-status-warning-tint px-2 py-0.5 text-caption font-semibold text-status-warning">
                                            {t.clientOverview.expiringSoon}
                                        </span>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* The lines this client holds, beside the policies that make them up. */}
            {customer.crossSell && (
                <section className="pw-card pw-pad">
                    <CardHead
                        as="h3"
                        icon={Users}
                        title={t.clientOverview.linesHeld}
                        meta={<span className="tabular-nums" data-count="client.linesHeldCount">{activeLines.length}</span>}
                    />
                    {activeLines.length === 0 ? (
                        <p className="mt-4 text-sm text-muted-foreground">{t.clientOverview.noLines}</p>
                    ) : (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                            {activeLines.map((line) => (
                                <span
                                    key={line}
                                    className="rounded-full bg-status-success-tint px-2.5 py-1 text-caption font-semibold text-status-success"
                                >
                                    {branchLabel(line, language === 'el' ? 'el' : 'en')}
                                </span>
                            ))}
                        </div>
                    )}
                </section>
            )}

            {/* Identified Gaps — tiles on the sunken surface. The severity used
                to paint a coloured side bar per tile; severity is not a verdict
                until an underwriter says so, so the tile carries the finding, the
                likelihood pill and the note, and nothing else. */}
            {openOpportunities.length > 0 && (
                <section className="pw-card pw-pad lg:col-span-3">
                    <CardHead
                        as="h3"
                        icon={AlertTriangle}
                        title={t.clientOverview.identifiedGaps}
                        meta={<span className="tabular-nums">{openOpportunities.length}</span>}
                    />
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        {openOpportunities.map((opp) => (
                            <div key={opp.opportunityId} className="pw-subcard p-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-semibold text-foreground">
                                        {opp.gapTitle}
                                    </p>
                                    {opp.conversionLikelihood && (
                                        <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-caption font-semibold ${
                                            opp.conversionLikelihood === "high"
                                                ? "bg-status-success-tint text-status-success"
                                                : opp.conversionLikelihood === "medium"
                                                    ? "bg-status-warning-tint text-status-warning"
                                                    : "bg-muted text-muted-foreground"
                                        }`}>
                                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                            {/* When there's no numeric score, fall back to the LOCALISED
                                                likelihood label (as OpportunitiesClient does) — the raw
                                                "high"/"medium"/"low" enum was shown to Greek agents. */}
                                            {opp.conversionScore != null ? `${opp.conversionScore}%` : t.agentPages.opportunities.likelihood[opp.conversionLikelihood]}
                                        </span>
                                    )}
                                </div>
                                <p className="mt-1 line-clamp-2 text-caption text-muted-foreground">
                                    {opp.notes}
                                </p>
                                {onCreateProposal && (
                                    <button
                                        type="button"
                                        onClick={() => onCreateProposal(opp.gapId)}
                                        className="mt-2 inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-primary hover:underline dark:text-mint"
                                    >
                                        <Plus className="h-3 w-3" aria-hidden="true" />
                                        {t.clientOverview.createProposal}
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    )
}
