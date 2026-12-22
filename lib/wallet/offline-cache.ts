/** An advisor's questionnaire, saved as it is typed until it is sent. */
export const QUESTIONNAIRE_DRAFT_PREFIX = "pw-questionnaire-draft-"

/**
 * On sign-out: what this person left on the device. Drafts can hold health
 * answers. A session that merely expired keeps them, so work in progress
 * survives signing back in.
 */
export async function clearDeviceCopies() {
    try {
        for (const key of Object.keys(window.localStorage)) {
            if (key.startsWith(QUESTIONNAIRE_DRAFT_PREFIX)) window.localStorage.removeItem(key)
        }
    } catch {
        // Browsers with storage disabled must still be able to sign out.
    }
    await clearOfflineCard()
}

/** Keep the roadside card out of a subsequent session on a shared device. */
export async function clearOfflineCard() {
    try {
        navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_OFFLINE_CARD" })
        await (await caches.open("pw-offline-v1")).delete("/api/v1/me/offline-card")
    } catch {
        // Browsers with storage disabled must still be able to sign out.
    }
}
