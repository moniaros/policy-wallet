"use client"

import Link from "next/link"
import { ArrowRight, ChartNoAxesCombined } from "lucide-react"
import { monthlyAmount } from "@/lib/intelligence/plan"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { localizeHref } from "@/lib/seo/locale-links"

export function IntelligenceLink({ language, source }: {
    language: "el" | "en"
    source: "agent_pricing" | "public_pricing"
}) {
    const t = (el: string, en: string) => language === "el" ? el : en
    return (
        <Link prefetch={false} href={source === "agent_pricing" ? "/market-desk" : localizeHref("/intelligence", language)}
            onClick={() => trackJourneyEvent("upgrade_trigger_clicked", {
                plan: "intelligence", trigger_source: source, locale: language, billing_period: "monthly",
            })}
            className="mb-7 flex flex-wrap items-center gap-4 rounded-3xl bg-[#103e37] px-5 py-5 text-white hover:bg-[#185249] focus-visible:outline-2 focus-visible:outline-offset-4 sm:px-7">
            <ChartNoAxesCombined size={28} aria-hidden />
            <span className="grid flex-[1_1_22rem] gap-1">
                <strong className="text-xl tracking-tight">Insurance Intelligence</strong>
                <span className="text-sm leading-relaxed text-emerald-50">
                    {t("Συγκρίνετε το γραφείο σας με την αγορά και δείτε την αξία των επόμενων ανανεώσεων. Ξεχωριστή συνδρομή για έναν ασφαλιστή.",
                       "Benchmark your agency against the market and see which premiums are due for renewal. Separate subscription for one agent.")}
                </span>
            </span>
            <span data-fact="intelligence.price" className="flex flex-wrap items-center gap-3 text-lg font-bold">
                {monthlyAmount(language)} {t("τον μήνα", "a month")}
                <ArrowRight size={20} aria-hidden />
            </span>
        </Link>
    )
}
