import type { MetadataRoute } from "next"

/**
 * /sitemap.xml lists everything. These per-section, per-language files list the
 * same entries again so that Search Console can answer "how many of the English
 * glossary terms are indexed?": its page-indexing report filters by submitted
 * sitemap and by nothing finer. Not advertised in robots.txt; submitted by hand.
 */
const SECTIONS = ["pages", "products", "guides", "glossary"] as const
const LOCALES = ["el", "en"] as const

export const SITEMAP_FILES: readonly string[] = SECTIONS.flatMap((section) =>
    LOCALES.map((locale) => `${section}-${locale}.xml`),
)

/** The one section file a public path belongs to. */
export function sitemapFileFor(pathname: string): string {
    const isEnglish = pathname === "/en" || pathname.startsWith("/en/")
    const path = isEnglish ? pathname.slice(3) : pathname
    const section = /^\/product(\/|$)/.test(path)
        ? "products"
        : /^\/guides(\/|$)/.test(path)
          ? "guides"
          : /^\/lexiko(\/|$)/.test(path)
            ? "glossary"
            : "pages"
    return `${section}-${isEnglish ? "en" : "el"}.xml`
}

const escapeXml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export function renderSitemapXml(entries: MetadataRoute.Sitemap): string {
    const urls = entries.map((entry) => {
        const alternates = Object.entries(entry.alternates?.languages ?? {}).map(
            ([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeXml(String(href))}"/>`,
        )
        const lastModified = entry.lastModified
            ? `<lastmod>${new Date(entry.lastModified).toISOString()}</lastmod>`
            : ""
        return `<url><loc>${escapeXml(entry.url)}</loc>${alternates.join("")}${lastModified}</url>`
    })
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
        ...urls,
        "</urlset>",
        "",
    ].join("\n")
}
