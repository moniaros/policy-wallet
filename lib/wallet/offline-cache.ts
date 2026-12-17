/** Keep the roadside card out of a subsequent session on a shared device. */
export async function clearOfflineCard() {
    try {
        navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_OFFLINE_CARD" })
        await (await caches.open("pw-offline-v1")).delete("/api/v1/me/offline-card")
    } catch {
        // Browsers with storage disabled must still be able to sign out.
    }
}
