// One handoff within this tab. URLs (including Next prefetch requests) must
// never contain the address typed on the homepage.
const key = "pw:landing-email"

export function rememberLandingEmail(email: string) {
    try {
        sessionStorage.setItem(key, JSON.stringify({ email: email.trim().slice(0, 254), expires: Date.now() + 120_000 }))
    } catch {
        // Storage can be disabled. Signup still works without a prefill.
    }
}

export function takeLandingEmail(): string {
    try {
        const raw = sessionStorage.getItem(key)
        if (!raw) return ""
        sessionStorage.removeItem(key)
        const data = JSON.parse(raw)
        if (typeof data?.email === "string" && data.expires > Date.now()) return data.email
    } catch {
        // Ignore invalid or inaccessible state.
    }
    return ""
}
