"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useLanguage } from "@/contexts/LanguageContext"
import type { CarriedAgentPlan } from "@/lib/pricing/carried-agent-plan"

const DISMISS_KEY = "pw-carried-agent-plan-dismissed"

/**
 * An advisor who picks a paid plan and confirms their email from the message
 * lands on the dashboard, past the setup steps that used to be the only thing
 * leading to that plan. This is the way back to it, until they put it away.
 */
export function CarriedAgentPlanCard({ plan }: { plan: CarriedAgentPlan }) {
    const { t } = useLanguage()
    const copy = t.billing.carriedPlan
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        try {
            if (window.localStorage.getItem(DISMISS_KEY) === plan.id) return
        } catch { /* Storage blocked: show it. */ }
        setVisible(true)
    }, [plan.id])

    if (!visible) return null

    const dismiss = () => {
        try { window.localStorage.setItem(DISMISS_KEY, plan.id) } catch { /* Put away for this visit only. */ }
        setVisible(false)
    }

    return (
        <div className="mx-auto max-w-page-wide px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <section aria-label={copy.title} className="pw-card flex flex-wrap items-center gap-x-4 gap-y-2 border-primary/30 p-4">
            <div className="min-w-0 flex-1 basis-60">
                <h2 className="text-body-sm font-semibold text-foreground">{copy.title}</h2>
                <p className="mt-0.5 text-caption text-muted-foreground">{copy.body.replace("{plan}", plan.name)}</p>
            </div>
            <Link href={plan.href} className="pw-primary-button pw-btn-sm">{copy.view.replace("{plan}", plan.name)}</Link>
            <button type="button" onClick={dismiss} className="inline-flex min-h-11 items-center px-1 text-caption font-semibold text-muted-foreground hover:text-foreground">
                {copy.dismiss}
            </button>
        </section>
        </div>
    )
}
