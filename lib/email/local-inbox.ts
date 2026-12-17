// Explicitly opt a loopback preview into a local Mailpit capture. Never
// accept a destination from a request, or route a hosted account here.
export function localInboxUrl() {
    const port = process.env.LOCAL_MAILPIT_PORT
    if (process.env.NODE_ENV === "development") return null
    if (!port || process.env.VERCEL || !/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) return null
    try {
        for (const value of [process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.DATABASE_URL]) {
            if (!value || !["127.0.0.1", "localhost"].includes(new URL(value).hostname)) return null
        }
        return `http://127.0.0.1:${port}`
    } catch {
        return null
    }
}
