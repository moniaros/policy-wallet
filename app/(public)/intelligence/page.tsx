import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbJsonLd } from "@/lib/seo/jsonld"
import { IntelligenceLanding } from "@/components/intelligence/IntelligenceLanding"
import { intelligenceSalesOpen } from "@/lib/intelligence/billing"

export const revalidate = 300

export const metadata = buildMarketingMetadata("intelligence", "el")

export default async function Page() {
    return (
        <StaticLanguageProvider language="el" counterpartPath="/en/intelligence">
            <IntelligenceLanding salesOpen={await intelligenceSalesOpen()} language="el" />
            <JsonLd data={breadcrumbJsonLd(["intelligence"])} />
        </StaticLanguageProvider>
    )
}
