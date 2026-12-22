/**
 * The push services browsers subscribe to. The endpoint is a URL the client
 * hands us and our server later POSTs to, so anything else — an internal
 * address, somebody's own server — is refused at registration and at send.
 */
const PUSH_HOSTS = [
    "fcm.googleapis.com", // Chrome, Edge on Android, Samsung Internet, Opera
    "updates.push.services.mozilla.com", // Firefox
]
const PUSH_HOST_SUFFIXES = [
    ".push.apple.com", // Safari and iOS PWAs
    ".notify.windows.com", // Edge on Windows
]

export function isPushServiceEndpoint(endpoint: string): boolean {
    let url: URL
    try {
        url = new URL(endpoint)
    } catch {
        return false
    }
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false
    return PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix))
}
