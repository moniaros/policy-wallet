"use client"

import { Users } from "lucide-react"
import Link from "next/link"
import type { Bilingual } from "@/lib/services/gap-engine/risk-types"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"

interface HouseholdView {
    userId: string
    name: string
    impact: number
    factors: { exposure: number }
    whatChanged: Bilingual | null
    whyItMatters: Bilingual
    nextAction: Bilingual
    confidence: "high" | "medium" | "low"
    healthIndex: number | null
    dependantCount: number
}

export interface AdvisorBookViewProps {
    language: "en" | "el"
    overview: {
        householdCount: number; peopleCovered: number; urgentHouseholds: number
        openAreas: number; unknownHouseholds: number; medianHealth: number | null
        whatChanged: Bilingual | null; whyItMatters: Bilingual; nextAction: Bilingual
    }
    households: HouseholdView[]
    totalCustomers: number
    truncated: boolean
    page?: number
    failedCount?: number
    hasNextPage?: boolean
}

export function AdvisorBookView({ language, overview, households, totalCustomers, page = 1, failedCount = 0, hasNextPage = false }: AdvisorBookViewProps) {
    const copy = agentWorkspaceCopy[language]
    // One sentence true of every client on the page is said once, above them.
    const shared = (pick: (h: HouseholdView) => string) =>
        households.length > 1 && households.every((h) => pick(h) === pick(households[0])) ? pick(households[0]) : null
    const why = (h: HouseholdView) => h.whyItMatters[language]
    const next = (h: HouseholdView) => h.nextAction[language]
    const [sharedWhy, sharedNext] = [shared(why), shared(next)]
    return <div className="space-y-6">
        <header>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Users className="h-5 w-5" aria-hidden="true" />{copy.title}</h1>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">{copy.scope}</p>
        </header>
        <dl className="flex flex-wrap gap-x-8 gap-y-4 border-y border-border py-4">
            {[[copy.total, totalCustomers], [copy.assessed, households.length], [copy.unknown, overview.unknownHouseholds], [copy.failed, failedCount]].map(([label, value]) =>
                <div key={label}><dt className="text-caption text-muted-foreground">{label}</dt><dd className="text-lg font-semibold tabular-nums">{value}</dd></div>
            )}
        </dl>
        {failedCount > 0 && <p role="status" className="text-sm text-status-warning">{copy.failedHelp}</p>}
        <p className="text-sm text-muted-foreground">{copy.order}</p>
        {(sharedWhy || sharedNext) && <div className="pw-card pw-pad space-y-1 text-sm">
            <h2 className="font-semibold">{copy.forEveryClient}</h2>
            {sharedWhy && <p className="text-muted-foreground">{sharedWhy}</p>}
            {sharedNext && <p>{sharedNext}</p>}
        </div>}
        {households.length === 0 ? <p>{copy.empty}</p> : <ul className="divide-y divide-border">
            {households.map(household => <li key={household.userId} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0 max-w-prose">
                    <Link href={`/customers/${household.userId}`} className="inline-flex min-h-6 items-center font-semibold hover:underline [overflow-wrap:anywhere]">{household.name}</Link>
                    {household.whatChanged && <p className="mt-1 text-sm">{household.whatChanged[language]}</p>}
                    {!sharedWhy && <p className="mt-1 text-sm text-muted-foreground">{why(household)}</p>}
                    {!sharedNext && <p className="mt-1 text-sm font-medium">{next(household)}</p>}
                </div>
                <Link href={`/customers/${household.userId}`} aria-label={`${copy.review}: ${household.name}`} className="pw-soft-button shrink-0">{copy.review}</Link>
            </li>)}
        </ul>}
        <nav aria-label={copy.title} className="flex justify-between gap-4">
            {page > 1 ? <Link className="pw-soft-button" href={`/insights/book?page=${page - 1}`}>{copy.previous}</Link> : <span />}
            {hasNextPage && <Link className="pw-soft-button" href={`/insights/book?page=${page + 1}`}>{copy.next}</Link>}
        </nav>
    </div>
}
