"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { CHECKOUT_LEFT_PARAM, CHECKOUT_LEFT_VALUE } from "@/lib/billing/checkout-left"

/** Says that nothing was charged to somebody who came back from the payment page without paying. */
export function CheckoutLeftNotice() {
    const { t } = useLanguage()
    const pathname = usePathname()

    useEffect(() => {
        const url = new URL(window.location.href)
        if (url.searchParams.get(CHECKOUT_LEFT_PARAM) !== CHECKOUT_LEFT_VALUE) return
        // After the root <Toaster> has subscribed (see SignInNotice). The marker
        // goes with the message: a reload, or a bookmark opened after a later
        // purchase, must not repeat a sentence that has stopped being true.
        const timer = window.setTimeout(() => {
            toast.message(t.billing.checkoutLeft, { id: "checkout-left", duration: 20_000, closeButton: true })
            url.searchParams.delete(CHECKOUT_LEFT_PARAM)
            window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
        }, 0)
        return () => window.clearTimeout(timer)
    }, [pathname, t])

    return null
}
