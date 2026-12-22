import { quoteMessage } from "@/lib/intelligence/quotes"
import type { Metadata } from "next"
import ContactPageClient from "../../contact/ContactPageClient"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { StaticLanguageProvider } from "@/contexts/LanguageContext"
import { JsonLd, breadcrumbEnJsonLd, organizationJsonLd } from "@/lib/seo/jsonld"

export const metadata: Metadata = buildMarketingMetadata("contact", "en")

export default async function ContactPageEnglish({
    searchParams,
}: {
    searchParams: Promise<{ interest?: string | string[] }>
}) {
    const message = quoteMessage("en", (await searchParams).interest)
    return (
        <StaticLanguageProvider language="en" counterpartPath="/contact">
            <ContactPageClient key={message} locale="en" quote={message} />
            <JsonLd data={[breadcrumbEnJsonLd(["contact"]), organizationJsonLd("en")]} />
        </StaticLanguageProvider>
    )
}
