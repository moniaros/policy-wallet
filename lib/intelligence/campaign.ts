"use client"

import { hasAnalyticsConsent, readConsentFromDocument } from "@/lib/compliance/consent"
import { track } from "@vercel/analytics"

import { channelFor, type Channel } from "./campaign-source"
export { channelFor } from "./campaign-source"
const store = "pw_ii_channel"
const maxAge = 30 * 60 * 1000

// A short-lived same-tab campaign code only. Never copy free text, URLs, emails or visitor IDs.
export function campaignChannel(landing?: URLSearchParams): Channel | undefined {
    try {
        if (!hasAnalyticsConsent(readConsentFromDocument())) {
            sessionStorage.removeItem(store)
            return
        }
        if (landing && ["utm_source", "utm_medium", "utm_campaign"].some(k => landing.has(k))) {
            const channel = channelFor(landing)
            if (channel) sessionStorage.setItem(store, JSON.stringify({ channel, at: Date.now() }))
            else sessionStorage.removeItem(store)
            return channel
        }
        const raw = sessionStorage.getItem(store)
        if (!raw) return
        const saved = JSON.parse(raw)
        const age = Date.now() - saved.at
        if (age >= 0 && age < maxAge && (saved.channel === "linkedin" || saved.channel === "brevo")) return saved.channel
        sessionStorage.removeItem(store)
    } catch { /* Storage restrictions must never block billing. */ }
}

export function campaignStep(step: "visit" | "signup_click" | "signin_click" | "registered" | "checkout" | "compare") {
    const source = campaignChannel()
    if (source) {
        try { track("ii_launch_" + source + "_" + step) } catch { /* non-blocking */ }
    }
    return source
}
