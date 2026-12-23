import { notFound } from "next/navigation"
import sitemap from "@/app/sitemap"
import { SITEMAP_FILES, renderSitemapXml, sitemapFileFor } from "@/lib/seo/sitemap-sections"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
    return SITEMAP_FILES.map((file) => ({ file }))
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
    const { file } = await params
    if (!SITEMAP_FILES.includes(file)) notFound()

    const entries = sitemap().filter((entry) => sitemapFileFor(new URL(entry.url).pathname) === file)
    return new Response(renderSitemapXml(entries), {
        headers: { "Content-Type": "application/xml; charset=utf-8" },
    })
}
