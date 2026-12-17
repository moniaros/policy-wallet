"use client"

import React, { createContext, useContext, useEffect, useState, ReactNode } from "react"
import { toast } from "sonner"
import { WifiOff } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface OfflineContextType {
    isOnline: boolean
}

const OfflineContext = createContext<OfflineContextType>({
    isOnline: true,
})

export const useOffline = () => useContext(OfflineContext)

// The root layout also serves public pages without a translation dictionary.
const OFFLINE_MESSAGE = {
    el: "Είστε εκτός σύνδεσης. Ελέγξτε τη σύνδεσή σας στο διαδίκτυο.",
    en: "You are offline. Check your internet connection.",
} as const
const TOAST_ID = "offline-toast"

export function OfflineProvider({ children }: { children: ReactNode }) {
    const [isOnline, setIsOnline] = useState(true)
    const { language } = useLanguage()
    const lang: "el" | "en" = language === "el" ? "el" : "en"

    useEffect(() => {
        let timer: number | undefined
        let probe: AbortController | undefined
        let warned = false

        function cancelCheck() {
            window.clearTimeout(timer)
            probe?.abort()
            probe = undefined
        }

        function connected() {
            cancelCheck()
            setIsOnline(true)
            if (warned) toast.dismiss(TOAST_ID)
            warned = false
        }

        async function verify() {
            if (navigator.onLine) return connected()
            if (document.hidden) return

            // The browser's network flag is only a hint. This static resource
            // bypasses the service worker's saved pages. Any HTTP response,
            // even an error status, means the network is reachable.
            const request = new AbortController()
            probe = request
            const timeout = window.setTimeout(() => request.abort(), 5000)
            try {
                await fetch("/manifest.json", {
                    method: "HEAD", cache: "no-store", credentials: "omit", signal: request.signal,
                })
                if (probe === request) connected()
            } catch {
                if (probe !== request) return
                if (navigator.onLine) return connected()
                if (document.hidden) return
                if (!warned) {
                    warned = true
                    setIsOnline(false)
                    toast.warning(OFFLINE_MESSAGE[lang], {
                        icon: <WifiOff className="w-4 h-4" />,
                        duration: Infinity,
                        id: TOAST_ID,
                    })
                }
                // Recover even when the browser misses the online event.
                timer = window.setTimeout(verify, 30000)
            } finally {
                window.clearTimeout(timeout)
                if (probe === request) probe = undefined
            }
        }

        function reconcile() {
            cancelCheck()
            if (navigator.onLine) return connected()
            if (!document.hidden) timer = window.setTimeout(verify, 3000)
        }

        reconcile()
        window.addEventListener("online", connected)
        window.addEventListener("offline", reconcile)
        window.addEventListener("pageshow", reconcile)
        document.addEventListener("visibilitychange", reconcile)
        return () => {
            cancelCheck()
            if (warned) toast.dismiss(TOAST_ID)
            window.removeEventListener("online", connected)
            window.removeEventListener("offline", reconcile)
            window.removeEventListener("pageshow", reconcile)
            document.removeEventListener("visibilitychange", reconcile)
        }
    }, [lang])

    return (
        <OfflineContext.Provider value={{ isOnline }}>
            {children}
        </OfflineContext.Provider>
    )
}
