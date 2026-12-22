"use client"

import { useEffect, useState } from "react"
import { CircleCheck } from "lucide-react"
import type { Translations } from "@/contexts/LanguageContext"
import { OFFLINE_CARD_URL, saveOfflineCard } from "@/lib/wallet/offline-cache"

type Saved = "all" | "partly" | "basics"

/** What the saved copy holds for the policies on this page. Null when it cannot be read back. */
async function savedFor(policyIds: readonly string[]): Promise<Saved | null> {
    if (policyIds.length === 0) return "basics"
    const body = await (await caches.match(OFFLINE_CARD_URL))?.json()
    const rows: unknown = body?.data?.rows
    if (!Array.isArray(rows)) return null
    const ids = new Set(rows.map((row: { id?: string }) => row.id))
    return policyIds.every((id) => ids.has(id)) ? "all" : "partly"
}

/**
 * Keeps the phone numbers on the device and says so only once they can be read back
 * from it. A partner's policy, or one with no number at all, is on the page but not in
 * the copy: then it says that, because someone may count on it with no signal.
 */
export function SavedForOffline({ policyIds, copy }: { policyIds: string[]; copy: Translations["incident"] }) {
    const [saved, setSaved] = useState<Saved | null>(null)
    const key = policyIds.join()
    useEffect(() => {
        const controller = new AbortController()
        navigator.serviceWorker?.addEventListener(
            "message",
            (event: MessageEvent) => {
                if (event.data?.type === "OFFLINE_CARD_CLEARED") setSaved(null)
                if (event.data?.type !== "OFFLINE_CARD_SAVED") return
                void savedFor(key ? key.split(",") : [])
                    .catch(() => null)
                    .then((result) => {
                        if (!controller.signal.aborted) setSaved(result)
                    })
            },
            { signal: controller.signal }
        )
        void saveOfflineCard(controller.signal)
        return () => controller.abort()
    }, [key])
    return (
        <p role="status" className="flex min-h-5 items-start gap-2 text-caption text-muted-foreground">
            {saved && (
                <>
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-success" aria-hidden="true" />
                    <span>{saved === "all" ? copy.savedOffline : [copy.savedBasics, saved === "partly" && copy.savedPartly].filter(Boolean).join(" ")}</span>
                </>
            )}
        </p>
    )
}
