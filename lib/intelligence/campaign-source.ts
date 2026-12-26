import { hasAnalyticsConsent, parseConsentCookie } from "@/lib/compliance/consent"

export const LAUNCH = "ii_agent_launch"
export type Channel = "linkedin" | "brevo"

export function channelFor(params: URLSearchParams): Channel | undefined {
    const single = (key: string) => params.getAll(key).length === 1 ? params.get(key) : null
    if (single("utm_campaign") !== LAUNCH) return
    const source = single("utm_source")
    const medium = single("utm_medium")
    if (source === "linkedin" && medium === "organic_social") return "linkedin"
    if (source === "brevo" && medium === "email") return "brevo"
}

export function permittedSource(values: unknown[], cookie: string | null): Channel | undefined {
    if (values.length !== 1 || !hasAnalyticsConsent(parseConsentCookie(cookie))) return
    const [value] = values
    return value === "linkedin" || value === "brevo" ? value : undefined
}
