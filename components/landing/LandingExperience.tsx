"use client"

import { useState, type ReactNode } from "react"
import type { LandingLocale } from "@/types/landing-content"
import { LandingHeader } from "./LandingHeader"
import { GrafiHero } from "./GrafiHero"
import { PublicMegaFooter } from "./PublicMegaFooter"

/** Keep the choice local to this visit. Both content slots are server-rendered. */
export function LandingExperience({ locale, professionalContent, children }: {
    locale: LandingLocale
    professionalContent: ReactNode
    children: ReactNode
}) {
    const [professional, setProfessional] = useState(false)
    const audience = professional ? "agent" : "policyholder"
    return (
        <div className="pw-home min-h-screen bg-white text-neutral-900 selection:bg-brand-green/20 selection:text-neutral-900 dark:bg-slate-900 dark:text-white">
            <LandingHeader locale={locale} audience={audience} />
            <main id="main-content" tabIndex={-1}>
                <GrafiHero locale={locale} professional={professional} onSelectRole={setProfessional} />
                {professional ? professionalContent : children}
            </main>
            <PublicMegaFooter locale={locale} audience={audience} />
        </div>
    )
}
