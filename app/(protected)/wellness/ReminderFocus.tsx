"use client"

import { useEffect, useRef } from "react"
import { useLanguage } from "@/contexts/LanguageContext"

export function ReminderFocus({ target }: { target: string }) {
    const fallback = useRef<HTMLParagraphElement>(null)
    const { t } = useLanguage()
    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            const element = document.getElementById(target)
            if (fallback.current) fallback.current.hidden = !!element
            const focus = element ?? fallback.current
            if (!focus) return
            for (let parent = focus.parentElement; parent; parent = parent.parentElement) {
                if (parent instanceof HTMLDetailsElement) parent.open = true
            }
            focus.tabIndex = -1
            focus.focus({ preventScroll: true })
            focus.scrollIntoView({ block: "start" })
        })
        return () => cancelAnimationFrame(frame)
    }, [target])
    return <p hidden ref={fallback} className="pw-card pw-pad scroll-mt-24">{t.apiErrors.notFound}</p>
}
