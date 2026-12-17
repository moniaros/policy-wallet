"use client"

import { useEffect, useRef, useTransition } from "react"
import { useRouter } from "next/navigation"

/** Refresh this checkout, including one-off purchases. Stop after a minute,
 * avoid overlapping requests and let the server remove us on confirmation. */
export function ActivationPoller() {
    const router = useRouter()
    const [busy, startTransition] = useTransition()
    const deadline = useRef<number | null>(null)
    useEffect(() => {
        deadline.current ??= Date.now() + 60000
        if (busy || Date.now() >= deadline.current) return
        const id = window.setInterval(() => {
            if (Date.now() >= deadline.current!) {
                window.clearInterval(id)
            } else if (!document.hidden) {
                startTransition(() => router.refresh())
            }
        }, 5000)
        return () => window.clearInterval(id)
    }, [router, busy])
    return null
}
