/**
 * What kind of page an event happened on, for Google Analytics custom
 * dimensions. Reports could previously group only by raw URL, so "do guides or
 * product pages bring sign-ups?" had no answer (GA4 review 2026-12-23).
 *
 * Only public pages are described in detail. A signed-in path can carry a
 * policy or customer id, so it is reduced to the single word "app".
 */
export type PageContext = {
    page_type: string
    page_language?: "el" | "en"
    insurance_branch?: string
    content_slug?: string
}

const SECTION_TYPES: Readonly<Record<string, string>> = {
    "": "home",
    product: "product",
    guides: "guide",
    lexiko: "glossary",
    pricing: "pricing",
    needs: "needs_check",
    compare: "compare",
    solutions: "for_agents",
    "for-agents": "for_agents",
    intelligence: "for_agents",
    contact: "contact",
    auth: "auth",
    ...Object.fromEntries(
        [
            "changelog", "company", "cookies", "landing", "methodology", "perks", "platform",
            "privacy", "status", "subprocessors", "terms", "trust",
        ].map((segment) => [segment, "company_info"]),
    ),
}

export function pageContextFor(pathname: string): PageContext {
    const segments = pathname.split("/").filter(Boolean)
    const isEnglish = segments[0] === "en"
    const [section = "", child] = isEnglish ? segments.slice(1) : segments

    const type = Object.hasOwn(SECTION_TYPES, section) ? SECTION_TYPES[section] : "app"
    // The auth and app trees have one URL for both languages, so the path says
    // nothing about which one is on screen.
    if (type === "app" || type === "auth") return { page_type: type }

    const context: PageContext = { page_type: type, page_language: isEnglish ? "en" : "el" }
    if (!child) {
        if (section === "product" || section === "guides" || section === "lexiko") context.page_type = `${type}_index`
        return context
    }
    if (section === "product") context.insurance_branch = child
    if (section === "guides" || section === "lexiko") context.content_slug = child
    return context
}
