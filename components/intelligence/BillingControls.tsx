"use client"

import { useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { useRouter } from "next/navigation"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { ArrowRight } from "lucide-react"
import s from "./market.module.css"

export function BillingButton({ label, busy, primary = false }: { label: string; busy: string; primary?: boolean }) {
    const { pending } = useFormStatus()
    return (
        <button
            type="submit"
            onClick={primary ? () => trackJourneyEvent("upgrade_started", {
                tier: "intelligence", source: "market_desk",
            }) : undefined}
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

// Recheck a visible report at its paid boundary and while Stripe is collecting
// the renewal. The browser never decides whether the next period is paid.
export function RefreshRenewal({ paidThrough }: { paidThrough?: number }) {
    const router = useRouter()
    useEffect(() => {
        let timer: number
        let lastRequest = paidThrough ? 0 : Date.now()
        const check = () => {
            window.clearTimeout(timer)
            if (document.visibilityState !== "visible") return
            const now = Date.now()
            const boundary = paidThrough ? paidThrough * 1000 : 0
            if (boundary > now) {
                timer = window.setTimeout(check, Math.min(boundary - now + 1000, 86_400_000))
                return
            }
            if (now - lastRequest >= 30_000) {
                lastRequest = now
                router.refresh()
            }
            timer = window.setTimeout(check, 60_000)
        }
        check()
        document.addEventListener("visibilitychange", check)
        return () => {
            window.clearTimeout(timer)
            document.removeEventListener("visibilitychange", check)
        }
    }, [router, paidThrough])
    return null
}
