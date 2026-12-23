"use client"

import { useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { useRouter } from "next/navigation"
import { ArrowRight } from "lucide-react"
import s from "./market.module.css"

export function BillingButton({ label, busy, primary = false }: { label: string; busy: string; primary?: boolean }) {
    const { pending } = useFormStatus()
    return (
        <button
            type="submit"
            className={primary ? "pw-primary-button" : s.textLink}
            disabled={pending}
            aria-busy={pending}
        >
            {pending ? busy : label} <ArrowRight size={17} aria-hidden />
        </button>
    )
}

// A return URL is only a hint to re-check. All entitlement decisions are made
// by the server, including on visits which never passed through the return URL.
export function RefreshPayment({ label }: { label: string }) {
    const [exhausted, setExhausted] = useState(false)
    const router = useRouter()
    const attempts = useRef(0)
    useEffect(() => {
        const timer = window.setInterval(() => {
            if (++attempts.current >= 6) {
                window.clearInterval(timer)
                setExhausted(true)
            }
            router.refresh()
        }, 4000)
        return () => window.clearInterval(timer)
    }, [router])
    return exhausted ? (
        <button className={s.textLink} type="button" onClick={() => router.replace("/market-desk")}>
            {label}
        </button>
    ) : null
}
