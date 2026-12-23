/** The per-section sitemaps are a partition of /sitemap.xml: nothing lost, nothing listed twice. */
import { describe, expect, it } from "vitest"
import sitemap from "@/app/sitemap"
import { GET } from "@/app/sitemaps/[file]/route"
import { SITEMAP_FILES, renderSitemapXml, sitemapFileFor } from "@/lib/seo/sitemap-sections"

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

describe("section sitemaps", () => {
    it("together list exactly what /sitemap.xml lists", async () => {
        const all: string[] = []
        for (const file of SITEMAP_FILES) {
            const res = await GET(new Request("http://localhost"), { params: Promise.resolve({ file }) })
            expect(res.headers.get("content-type")).toMatch(/^application\/xml/)
            const urls = locs(await res.text())
            expect(urls.length, file).toBeGreaterThan(0)
            all.push(...urls)
        }
        expect(all.sort()).toEqual(sitemap().map((e) => e.url).sort())
    })

    it("files each path by section and language", () => {
        expect(sitemapFileFor("/")).toBe("pages-el.xml")
        expect(sitemapFileFor("/en")).toBe("pages-en.xml")
        expect(sitemapFileFor("/en/product/motor")).toBe("products-en.xml")
        expect(sitemapFileFor("/guides/x")).toBe("guides-el.xml")
        expect(sitemapFileFor("/en/lexiko")).toBe("glossary-en.xml")
    })

    it("escapes and keeps the language pairs", () => {
        const xml = renderSitemapXml([{ url: "https://x.gr/a?b=1&c=2", alternates: { languages: { en: "https://x.gr/en" } } }])
        expect(xml).toContain("<loc>https://x.gr/a?b=1&amp;c=2</loc>")
        expect(xml).toContain('hreflang="en" href="https://x.gr/en"')
    })
})
