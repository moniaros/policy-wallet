import { quoteMessage } from "@/lib/intelligence/quotes"
import type { Metadata } from "next"
import ContactPageClient from "./ContactPageClient"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbJsonLd, organizationJsonLd } from "@/lib/seo/jsonld"

export const metadata: Metadata = buildMarketingMetadata("contact")

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ interest?: string | string[] }> }) {
    const message = quoteMessage("el", (await searchParams).interest)
    return (
        <>
            <ContactPageClient key={message} locale="el" quote={message} />
            <JsonLd data={[breadcrumbJsonLd(["contact"]), organizationJsonLd()]} />
        </>
    )
}
