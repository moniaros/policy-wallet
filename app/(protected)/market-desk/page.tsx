import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveRequestRole } from "@/lib/auth/role-routing"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { renewalWindow } from "@/lib/intelligence/renewal-value"
import { visibleAgencyTotals } from "@/lib/intelligence/agent-book"
import { createMarket } from "@/lib/intelligence/market"
import { hasPaidIntelligenceSeat } from "@/lib/intelligence/access"
import { intelligenceBilling } from "@/lib/intelligence/billing"
import { IntelligenceOffer, ManageBilling, BillingNotice } from "@/components/intelligence/IntelligenceOffer"
import { RefreshRenewal } from "@/components/intelligence/BillingControls"
import { MarketReport } from "@/components/intelligence/MarketReport"
import { Benchmark } from "@/components/intelligence/Benchmark"
import s from "@/components/intelligence/market.module.css"

export const metadata: Metadata = { title: "Insurance Intelligence", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

export default async function MarketDeskPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const { dbUser, supabaseUser } = await getAuthenticatedUser()
    // Match the agent dashboard. Only roles from the database can be selected.
    const active = resolveRequestRole({ app_metadata: { roles: dbUser.roles } }, (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value)
    if (active !== "agent") redirect("/dashboard")

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const params = await searchParams
    const status = typeof params.billing === "string" ? params.billing : undefined
    const legacy = hasPaidIntelligenceSeat(supabaseUser, dbUser.id)
    const billing =
        legacy && !supabaseUser.app_metadata?.insurance_intelligence_customer
            ? {}
            : await intelligenceBilling(supabaseUser, dbUser.id)
    if (!legacy && !billing.paid && !billing.renewing) {
        return (
            <div className="pw-page-shell">
                <div className={s.wrap}>
                    <IntelligenceOffer language={language} locked billing={billing} status={status} />
                </div>
            </div>
        )
    }

    const { default: edition } = await import("@/lib/intelligence/edition.json")
    const { readWatchlist } = createMarket(edition)
    const list = readWatchlist(
        typeof params.ranking === "string" ? params.ranking : undefined,
        typeof params.watch === "string" ? params.watch : undefined,
    )
    const book = await visibleAgencyTotals(dbUser.id).catch(() => null)
    return (
        <div className="pw-page-shell">
            <div className={s.wrap}>
                {billing.portal && (
                    <div className={s.billing}>
                        {(billing.renewing || billing.paid) && <RefreshRenewal paidThrough={billing.paid?.end} />}
                        {billing.renewing && (
                            <p role="status">
                                {t(
                                    "Η ανανέωση βρίσκεται σε εξέλιξη. Η πρόσβασή σας παραμένει ενεργή.",
                                    "Your renewal is in progress. You still have access.",
                                )}
                            </p>
                        )}
                        {billing.paid && (
                            <p>
                                {billing.ending
                                    ? t("Πρόσβαση έως", "Access until")
                                    : t("Επόμενη ανανέωση", "Next renewal")}{" "}
                                {new Intl.DateTimeFormat(t("el-GR", "en-GB"), {
                                    dateStyle: "long",
                                    timeZone: "Europe/Athens",
                                }).format(billing.paid.end * 1000)}
                            </p>
                        )}
                        <ManageBilling language={language} />
                        <BillingNotice language={language} status={status} />
                    </div>
                )}
                {billing.paid && status === "return" && (
                    <section className={s.welcome} aria-labelledby="desk-welcome">
                        <div>
                            <h2 id="desk-welcome">{t("Η συνδρομή σας είναι ενεργή", "Your subscription is active")}</h2>
                            <p>{t("Επιλέξτε έναν κλάδο και δύο ασφαλιστικές. Πατήστε «Σύγκριση» για να δείτε τις διαφορές τους.", "Choose one line and two insurers, then select Compare to see how they differ.")}</p>
                        </div>
                        <a className="pw-primary-button" href="#rankings">{t("Σύγκριση ασφαλιστικών", "Compare insurers")}</a>
                    </section>
                )}
                <MarketReport edition={edition} language={language} watchlist={list} key={JSON.stringify(list)}>
                    <Benchmark edition={edition} language={language} book={book} horizon={renewalWindow(params.days)} />
                </MarketReport>
            </div>
        </div>
    )
}
