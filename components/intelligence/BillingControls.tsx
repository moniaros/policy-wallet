"use client"

import { campaignStep, campaignChannel, channelFor } from "@/lib/intelligence/campaign"
import { CONSENT_CHANGED_EVENT } from "@/lib/compliance/consent"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { authHref } from "@/lib/seo/locale-links"
import { beginSubscription } from "@/app/(protected)/market-desk/actions"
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

type Language = "el" | "en"

export function OfferActions({ language, salesOpen, placement }: {
    language: Language
    salesOpen: boolean
    placement: "top" | "bottom"
}) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const visited = useRef(false)
    useEffect(() => {
        if (placement !== "top") return
        const enter = () => {
            const params = new URLSearchParams(location.search)
            if (campaignChannel(params) && channelFor(params) && !visited.current) {
                visited.current = true
                campaignStep("visit")
            }
        }
        enter()
        window.addEventListener(CONSENT_CHANGED_EVENT, enter)
        return () => window.removeEventListener(CONSENT_CHANGED_EVENT, enter)
    }, [placement])
    function follow(destination: "sign_up" | "sign_in") {
        campaignStep(destination === "sign_up" ? "signup_click" : "signin_click")
        trackJourneyEvent("upgrade_trigger_clicked", {
            plan: "intelligence", trigger_source: "intelligence_offer", locale: language,
            billing_period: "monthly", placement, destination,
        })
    }
    return (
        <>
            {salesOpen && (
                <Link className="pw-primary-button" href={authHref("/auth/signup?role=agent&source=intelligence", language)}
                    onClick={() => follow("sign_up")} prefetch={false}>
                    {t("Δημιουργία λογαριασμού ασφαλιστή", "Create an agent account")} <ArrowRight size={17} aria-hidden />
                </Link>
            )}
            <Link href={authHref("/auth/signin?as=agent&callbackUrl=%2Fmarket-desk", language)}
                onClick={() => follow("sign_in")} prefetch={false} className={salesOpen ? s.textLink : "pw-primary-button"}>
                {salesOpen ? t("Έχω ήδη λογαριασμό", "I already have an account") : t("Είσοδος συνδρομητών", "Subscriber sign-in")}
            </Link>
        </>
    )
}

export function PurchaseForm({ language, resume }: { language: Language; resume: boolean }) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const channel = useRef<HTMLInputElement>(null)
    // Native required-field validation runs before submit, including keyboard submission.
    // This is a request to pay. Only a verified invoice can establish a sale.
    return (
        <form action={beginSubscription} className={s.purchase} onSubmit={() => {
            if (channel.current) channel.current.value = campaignStep("checkout") ?? ""
            trackJourneyEvent("upgrade_started", { tier: "intelligence", source: "market_desk" })
        }}>
            <input ref={channel} type="hidden" name="campaignChannel" />
            <label>
                <input name="businessCountry" type="checkbox" required value="GR" />
                {t("Επιβεβαιώνω ότι η επαγγελματική μου έδρα και η διεύθυνση τιμολόγησης είναι στην Ελλάδα.",
                    "I confirm my business and billing address are in Greece.")}
            </label>
            <BillingButton primary
                label={resume ? t("Επιστροφή στην πληρωμή", "Resume payment") : t("Συνέχεια για πληρωμή", "Continue to payment")}
                busy={t("Μετάβαση…", "Opening…")} />
            <small>{t("Θα ελέγξετε το ποσό στο Stripe πριν πληρώσετε.", "Review the total on Stripe before paying.")}</small>
        </form>
    )
}
