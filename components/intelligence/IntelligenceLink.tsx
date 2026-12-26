"use client"

import Link from "next/link"
import { useEffect, useRef } from "react"
import { ArrowRight, ChartNoAxesCombined } from "lucide-react"
import { monthlyAmount } from "@/lib/intelligence/plan"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { authHref, localizeHref } from "@/lib/seo/locale-links"

export function IntelligenceLink({ language, source }: {
    language: "el" | "en"
    source: "agent_pricing" | "public_pricing"
}) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const workspace = source === "agent_pricing"
    const panel = useRef<HTMLElement>(null)
    const seen = useRef(false)
    // The public page includes hidden plan panels. Count only a visible offer.
    useEffect(() => {
        if (!panel.current || seen.current || typeof IntersectionObserver === "undefined") return
        const observer = new IntersectionObserver(([entry]) => {
            if (seen.current || !entry?.isIntersecting || entry.intersectionRatio < 0.4) return
            seen.current = true
            observer.disconnect()
            trackJourneyEvent("upgrade_trigger_viewed", {
                plan: "intelligence", trigger_source: source, locale: language, billing_period: "monthly",
            })
        }, { threshold: 0.4 })
        observer.observe(panel.current)
        return () => observer.disconnect()
    }, [source, language])
    function follow(destination: "offer" | "desk" | "sign_in") {
        trackJourneyEvent("upgrade_trigger_clicked", {
            plan: "intelligence", trigger_source: source, locale: language, billing_period: "monthly", destination,
        })
    }
    return (
        <section ref={panel} aria-labelledby="agency-intelligence-title"
            className="mb-7 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-3xl bg-[#103e37] px-5 py-5 text-left text-white sm:px-7 sm:py-6">
            <div className="min-w-0 flex-[1_1_25rem]">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-emerald-100">
                    <ChartNoAxesCombined size={19} aria-hidden />
                    {t("Για ασφαλιστές και μεσίτες στην Ελλάδα", "For agents and brokers in Greece")}
                </div>
                <h2 id="agency-intelligence-title" className="text-2xl font-semibold tracking-tight">Insurance Intelligence</h2>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-emerald-50 sm:text-base">
                    {t("Συγκρίνετε την παραγωγή του γραφείου σας με την αγορά ανά κλάδο. Δείτε πώς αλλάζει το μερίδιο κάθε ασφαλιστικής, χωρίς εισαγωγή πελατών.",
                       "Compare your agency’s growth with the market by business line. See how each insurer’s share is changing without uploading client records.")}
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                <div>
                    <p data-fact="intelligence.price" className="flex items-baseline gap-2">
                        <strong className="text-3xl tracking-tight">{monthlyAmount(language)}</strong>
                        <span className="text-sm">{t("τον μήνα με ΦΠΑ", "a month incl. VAT")}</span>
                    </p>
                    <p className="mt-1 text-sm text-emerald-100">{t("Ξεχωριστή ατομική συνδρομή", "Separate individual subscription")}</p>
                </div>
                <div className="grid grow gap-1">
                    <Link prefetch={false} href={workspace ? "/market-desk" : localizeHref("/intelligence", language)}
                        onClick={() => follow(workspace ? "desk" : "offer")}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-[#103e37] hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                        {workspace ? t("Άνοιγμα ανάλυσης αγοράς", "Open Market Desk")
                            : t("Δείτε τη συνδρομή", "View subscription")}
                        <ArrowRight size={17} aria-hidden />
                    </Link>
                    {!workspace && (
                        <Link prefetch={false} href={authHref("/auth/signin?as=agent&callbackUrl=%2Fmarket-desk", language)}
                            onClick={() => follow("sign_in")}
                            className="inline-flex min-h-11 items-center justify-center rounded-full text-sm text-white underline underline-offset-4 hover:text-emerald-100">
                            {t("Έχω ήδη λογαριασμό", "I already have an account")}
                        </Link>
                    )}
                </div>
            </div>
        </section>
    )
}
