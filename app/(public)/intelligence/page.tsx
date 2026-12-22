import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbJsonLd } from "@/lib/seo/jsonld"
import { IntelligenceLanding } from "@/components/intelligence/IntelligenceLanding"

export const metadata = buildMarketingMetadata("intelligence", "el")

export default function Page() {
    return (
        <StaticLanguageProvider language="el" counterpartPath="/en/intelligence">
            <IntelligenceLanding language="el" />
            <JsonLd data={breadcrumbJsonLd(["intelligence"])} />
        </StaticLanguageProvider>
    )
}
