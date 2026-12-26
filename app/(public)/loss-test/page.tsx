import type { Metadata } from "next"
import { LossTestPageBody } from "./LossTestPageBody"
import { buildMarketingMetadata } from "@/lib/seo/marketing-pages"
import { JsonLd, breadcrumbJsonLd } from "@/lib/seo/jsonld"

export const metadata: Metadata = buildMarketingMetadata("loss-test")

export default function LossTestPage() {
    return (
        <>
            <LossTestPageBody locale="el" />
            <JsonLd data={[breadcrumbJsonLd(["loss-test"])]} />
        </>
    )
}
