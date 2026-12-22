"use client"

import { useEffect, useState } from "react"
import { CircleCheck } from "lucide-react"
import { saveOfflineCard } from "@/lib/wallet/offline-cache"

/**
 * Keeps the phone numbers on the device and says so only once the worker confirms
 * they are there. Until then, and wherever saving is not possible, it says nothing.
 */
export function SavedForOffline({ message }: { message: string }) {
    const [saved, setSaved] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        navigator.serviceWorker?.addEventListener(
            "message",
            (event: MessageEvent) => {
                if (event.data?.type === "OFFLINE_CARD_SAVED") setSaved(true)
                if (event.data?.type === "OFFLINE_CARD_CLEARED") setSaved(false)
            },
            { signal: controller.signal }
        )
        void saveOfflineCard(controller.signal)
        return () => controller.abort()
    }, [])
    return (
        <p role="status" className="flex min-h-5 items-start gap-2 text-caption text-muted-foreground">
            {saved && (
                <>
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-success" aria-hidden="true" />
                    {message}
                </>
            )}
        </p>
    )
}
