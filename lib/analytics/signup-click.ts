import { pageContextFor } from "@/lib/analytics/page-context"

/**
 * If a click landed on a link to sign-up from a public page, where on the page
 * the link was. Null for every other click.
 */
export function signupClickFrom(target: EventTarget | null, pathname: string): { cta_location: string } | null {
    if (!(target instanceof Element)) return null
    const href = target.closest("a[href]")?.getAttribute("href")
    if (!href || !/^\/auth\/signup(?:[/?#]|$)/.test(href)) return null

    const type = pageContextFor(pathname).page_type
    if (type === "app" || type === "auth") return null

    const region = target.closest("header, nav, footer, aside")?.tagName.toLowerCase()
    return { cta_location: region === "nav" ? "header" : region ?? "body" }
}
