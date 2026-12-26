import type { toFigures } from "./model"

/**
 * Carries the amounts of the public loss test into a new account.
 *
 * Income, savings and loans are more private than the needs check, so nothing is
 * written while someone types: only when they press the button that says the
 * amounts will be kept. A week later, or once the account has them, they are gone.
 */
const KEY = "pw_loss_check_v1"
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
type Figures = ReturnType<typeof toFigures>

export function keepLossFigures(figures: Figures, now = Date.now()) {
    try {
        window.localStorage.setItem(KEY, JSON.stringify({ savedAt: now, figures }))
    } catch {
        // Private mode or a full store: sign-up still works, only the amounts are lost.
    }
}

export function readLossFigures(now = Date.now()): Figures | null {
    try {
        const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "null")
        if (!stored) return null
        if (typeof stored.savedAt === "number" && now - stored.savedAt < MAX_AGE_MS && stored.figures) return stored.figures
        window.localStorage.removeItem(KEY)
    } catch {
        // Unreadable: treated as nothing kept.
    }
    return null
}

export function clearLossFigures() {
    try {
        window.localStorage.removeItem(KEY)
    } catch {
        // Nothing to clear.
    }
}
