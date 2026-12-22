import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbJsonLd } from "@/lib/seo/jsonld"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { MarketReport } from "@/components/intelligence/MarketReport"
import s from "@/components/intelligence/market.module.css"

export const metadata = buildMarketingMetadata("market-insights", "el")

export default function Page() {
    return (
        <StaticLanguageProvider language="el" counterpartPath="/en/market-insights">
            <PublicHeader locale="el" />
            <main className={s.public} id={SKIP_LINK_TARGET_ID} tabIndex={-1}>
                <div className={s.wrap}>
                    <MarketReport language="el" />
                </div>
            </main>
            <PublicMegaFooter locale="el" />
            <JsonLd data={breadcrumbJsonLd(["intelligence", "market-insights"])} />
        </StaticLanguageProvider>
    )
}
