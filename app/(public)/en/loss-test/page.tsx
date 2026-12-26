import type { Metadata } from "next"
import { LossTestPageBody } from "../../loss-test/LossTestPageBody"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbEnJsonLd } from "@/lib/seo/jsonld"

export const metadata: Metadata = buildMarketingMetadata("loss-test", "en")

export default function LossTestPageEnglish() {
    return (
        <>
            <LossTestPageBody locale="en" />
            <JsonLd data={[breadcrumbEnJsonLd(["loss-test"])]} />
        </>
    )
}
