"use client"

import { ShieldAlert } from "lucide-react"

import type { GapCoverageArea, GapMechanic } from "@/lib/wallet/gap-report"
import { AREA_CHIP_KEY, MECHANIC_CHIP_KEY } from "./chips"

interface GapReportSummaryBandProps {
    summary: {
        total: number
        underReview: number
        byMechanic: Partial<Record<GapMechanic, number>>
        byArea: Partial<Record<GapCoverageArea, number>>
    }
    copy: {
        summaryFoundPrefix: string
        summaryFoundOne: string
        summaryFoundMany: string
        /** «εκ των οποίων {count} υπό αξιολόγηση» — the count heading the disclosed section is labelled, not zeroed (R3). */
        summaryUnderReview?: string
        mechanics: Record<string, string>
        areas: Record<string, string>
    }
}

/**
 * The 5-second read: how many gaps and where they concentrate. Deterministic
 * dimensions only (mechanics + coverage areas) — deliberately NO severity
 * labels, scores, or € figures (severities are unvalidated placeholders).
 */
export function GapReportSummaryBand({ summary, copy }: GapReportSummaryBandProps) {
    if (summary.total === 0 && !summary.underReview) return null

    const mechanicChips = (Object.entries(summary.byMechanic) as Array<[GapMechanic, number]>)
        .filter(([, count]) => count > 0)
    const areaChips = (Object.entries(summary.byArea) as Array<[GapCoverageArea, number]>)
        .filter(([, count]) => count > 0)

    return (
        <div>
            <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <p className="text-sm font-semibold text-foreground">
                    {summary.total > 0 && <>{copy.summaryFoundPrefix} {summary.total}{" "}
                    {summary.total === 1 ? copy.summaryFoundOne : copy.summaryFoundMany}</>}
                    {summary.underReview > 0 && copy.summaryUnderReview && (
                        <span className="font-medium text-muted-foreground" data-count="gap.underReviewCount">
                            {summary.total > 0 && " · "}
                            {copy.summaryUnderReview.replace("{count}", String(summary.underReview))}
                        </span>
                    )}
                </p>
            </div>

            {(mechanicChips.length > 0 || areaChips.length > 0) && <div className="mt-2 flex flex-wrap gap-1.5">
                {mechanicChips.map(([mechanic, count]) => (
                    <span
                        key={mechanic}
                        className="rounded-full border border-border px-2.5 py-0.5 text-caption font-medium text-foreground"
                    >
                        {copy.mechanics[MECHANIC_CHIP_KEY[mechanic]]} · {count}
                    </span>
                ))}
                {areaChips.map(([area, count]) => (
                    <span
                        key={area}
                        className="rounded-full bg-muted px-2.5 py-0.5 text-caption font-medium text-foreground"
                    >
                        {copy.areas[AREA_CHIP_KEY[area]]} · {count}
                    </span>
                ))}
            </div>}
        </div>
    )
}
