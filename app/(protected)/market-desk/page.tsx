import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { parseRoles } from "@/lib/api-auth"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { visibleAgencyTotals } from "@/lib/intelligence/agent-book"
import { createMarket } from "@/lib/intelligence/market"
import { hasPaidIntelligenceSeat } from "@/lib/intelligence/access"
import { IntelligenceOffer } from "@/components/intelligence/IntelligenceOffer"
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
    const active = (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value ?? getPrimaryRole(dbUser.roles)
    // An active-role preference alone cannot grant access to market research.
    if (active !== "agent" || !parseRoles(dbUser.roles).includes("agent")) redirect("/dashboard")

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    if (!hasPaidIntelligenceSeat(supabaseUser, dbUser.id)) {
        return (
            <div className="pw-page-shell">
                <div className={s.wrap}>
                    <IntelligenceOffer language={language} locked />
                </div>
            </div>
        )
    }

    const { default: edition } = await import("@/lib/intelligence/edition.json")
    const { readWatchlist } = createMarket(edition)
    const params = await searchParams
    const list = readWatchlist(
        typeof params.ranking === "string" ? params.ranking : undefined,
        typeof params.watch === "string" ? params.watch : undefined,
    )
    const book = await visibleAgencyTotals(dbUser.id).catch(() => null)
    return (
        <div className="pw-page-shell">
            <div className={s.wrap}>
                <MarketReport edition={edition} language={language} watchlist={list} key={JSON.stringify(list)}>
                    <Benchmark edition={edition} language={language} book={book} />
                </MarketReport>
            </div>
        </div>
    )
}
