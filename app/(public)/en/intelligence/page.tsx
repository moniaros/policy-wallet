import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbEnJsonLd } from "@/lib/seo/jsonld"
import { IntelligenceLanding } from "@/components/intelligence/IntelligenceLanding"
import { intelligenceSalesOpen } from "@/lib/intelligence/billing"

export const revalidate = 300

export const metadata = buildMarketingMetadata("intelligence", "en")

export default async function Page() {
    return (
        <StaticLanguageProvider language="en" counterpartPath="/intelligence">
            <IntelligenceLanding salesOpen={await intelligenceSalesOpen()} language="en" />
            <JsonLd data={breadcrumbEnJsonLd(["intelligence"])} />
        </StaticLanguageProvider>
    )
}
