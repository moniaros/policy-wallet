import { getOrRegisterServiceWorker } from "@/lib/push/register"

/** The one personal response public/sw.js keeps. */
export const OFFLINE_CARD_URL = "/api/v1/me/offline-card"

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
        await (await caches.open("pw-offline-v1")).delete(OFFLINE_CARD_URL)
    } catch {
        // Browsers with storage disabled must still be able to sign out.
    }
}

/**
 * Ask the service worker to fetch and keep the card (public/sw.js caches the response
 * of this one request). On a first visit the worker is not in control yet, so the
 * request waits until it is; a request nobody intercepts would save nothing.
 */
export async function saveOfflineCard(signal: AbortSignal): Promise<void> {
    const registration = await getOrRegisterServiceWorker()
    if (!registration || signal.aborted) return
    const save = () => {
        void fetch(OFFLINE_CARD_URL, { cache: "no-store", signal }).catch(() => undefined)
    }
    if (navigator.serviceWorker.controller) save()
    else navigator.serviceWorker.addEventListener("controllerchange", save, { once: true, signal })
}
