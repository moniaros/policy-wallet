import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbEnJsonLd } from "@/lib/seo/jsonld"
import { IntelligenceLanding } from "@/components/intelligence/IntelligenceLanding"

export const metadata = buildMarketingMetadata("intelligence", "en")

export default function Page() {
    return (
        <StaticLanguageProvider language="en" counterpartPath="/intelligence">
            <IntelligenceLanding language="en" />
            <JsonLd data={breadcrumbEnJsonLd(["intelligence"])} />
        </StaticLanguageProvider>
    )
}
