"use client"

import { Check } from "lucide-react"
import { usePlanFacts } from "@/components/monetization/PlanFactsProvider"
import { carriedPlanAdditions } from "@/lib/pricing/public-pricing-content"

const TITLE = { el: "Τι προστέθηκε στο δωρεάν πλάνο", en: "What it adds to the free plan" }

/** What the plan just bought turns on, read from the live plan rows. */
export function PlanAdditions({ planId, language }: { planId: string; language: "el" | "en" }) {
    const { facts } = usePlanFacts()
    const lines = carriedPlanAdditions(planId, language, facts?.policyholder?.plans)
    if (lines.length === 0) return null
    return (
        <div className="mt-5 text-start">
            <h2 className="text-caption font-semibold text-muted-foreground">{TITLE[language]}</h2>
            <ul className="mt-2 space-y-2 text-sm text-foreground/80">
                {lines.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-mint" />
                        <span>{line}</span>
                    </li>
                ))}
            </ul>
        </div>
    )
}
