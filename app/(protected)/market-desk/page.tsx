import type { Metadata } from "next"
import { cookies } from "next/headers"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { parseRoles } from "@/lib/api-auth"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { visibleAgencyTotals } from "@/lib/intelligence/agent-book"
import { readWatchlist } from "@/lib/intelligence/market"
import { MarketReport } from "@/components/intelligence/MarketReport"
import { Benchmark } from "@/components/intelligence/Benchmark"
import s from "@/components/intelligence/market.module.css"

export const metadata: Metadata = { title: "PolicyWallet Intelligence", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

export default async function MarketDeskPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const params = await searchParams
    const list = readWatchlist(
        typeof params.ranking === "string" ? params.ranking : undefined,
        typeof params.watch === "string" ? params.watch : undefined,
    )
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const active = (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value ?? getPrimaryRole(dbUser.roles)
    const agent = active === "agent" && parseRoles(dbUser.roles).includes("agent")
    const book = agent ? await visibleAgencyTotals(dbUser.id).catch(() => null) : null
    return (
        <div className="pw-page-shell">
            <div className={s.wrap}>
                <MarketReport language={language} workspace watchlist={list} key={JSON.stringify(list)}>
                    <Benchmark language={language} agent={agent} book={book} />
                </MarketReport>
            </div>
        </div>
    )
}
