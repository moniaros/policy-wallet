"use client"

import { useId, useState, type FormEvent } from "react"
import { subscriptionCopy } from "@/lib/subscription-copy"
import { siteConfig } from "@/lib/seo/site"
import { trackJourneyEvent } from "@/lib/journey/funnel"

type Props = {
    language: string
    /** The display name, for the button. */
    plan: string
    /** The plan row's id, for the record. */
    planId: string
    billing: "annual" | "monthly"
}

/**
 * What a paid plan offers while it cannot be bought: leave an address, get one
 * email when it opens. It used to be a mailto link, which does nothing on a
 * computer without a mail program and asked the visitor to write the message.
 */
export function PlanOpening({ language, plan, planId, billing }: Props) {
    const locale = language === "en" ? "en" : "el"
    const copy = subscriptionCopy.opening
    const id = useId()
    const [open, setOpen] = useState(false)
    const [email, setEmail] = useState("")
    const [company, setCompany] = useState("")
    const [state, setState] = useState<"idle" | "sending" | "done" | "invalid" | "failed">("idle")

    const submit = async (event: FormEvent) => {
        event.preventDefault()
        // The upgrade window and setup screens are forms or live inside one.
        event.stopPropagation()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setState("invalid")
        setState("sending")
        try {
            const response = await fetch("/api/v1/plan-opening", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim(), locale, plan: planId, billing, company }),
            })
            // A redirect to the sign-in page also answers 200, so read the body.
            const payload = await response.json().catch(() => null)
            if (!response.ok || !payload?.data?.recorded) throw new Error("not recorded")
            trackJourneyEvent("plan_opening_requested", { plan: planId, billing_period: billing, locale })
            setState("done")
        } catch {
            setState("failed")
        }
    }

    if (state === "done") {
        return <p role="status" className="mt-2 text-sm font-semibold text-primary dark:text-mint">{copy.done[locale].replace("{plan}", plan)}</p>
    }

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-primary px-3 py-2 text-center text-sm font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-mint"
            >
                {copy.ask[locale].replace("{plan}", plan)}
            </button>
        )
    }

    const problem = state === "invalid" ? copy.invalid[locale]
        : state === "failed" ? copy.failed[locale].replace("{email}", siteConfig.contactEmail) : null

    return (
        <form noValidate onSubmit={submit} className="relative mt-2 grid gap-2 text-left">
            <label htmlFor={id} className="text-sm font-semibold text-foreground">{copy.label[locale]}</label>
            <input
                id={id}
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => { setEmail(event.target.value); if (state !== "sending") setState("idle") }}
                aria-invalid={state === "invalid" || undefined}
                aria-describedby={`${id}-note`}
                placeholder="name@example.com"
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground"
            />
            <input type="text" name="company" value={company} onChange={(event) => setCompany(event.target.value)}
                tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" />
            <button type="submit" disabled={state === "sending"} className="pw-primary-button pw-btn-sm w-full disabled:opacity-60">
                {state === "sending" ? copy.sending[locale] : copy.submit[locale]}
            </button>
            <p id={`${id}-note`} role={problem ? "alert" : undefined} className={`text-caption leading-snug ${problem ? "text-status-danger" : "text-muted-foreground"}`}>
                {problem ?? copy.promise[locale]}
            </p>
        </form>
    )
}
