import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { lossBandCopy } from "@/lib/i18n/loss-band"
import type { LossEvent } from "@/lib/risk/policy-facts"
import { localizeHref } from "@/lib/seo/locale-links"

export const lossTestHref = (locale: "el" | "en", event?: LossEvent) => `${localizeHref("/loss-test", locale)}${event ? `?event=${event}` : ""}`

/** The way into the public loss test from the home page and the insurance pages. */
export function LossCheckBand({ locale, event, heading: Heading = "h2" }: { locale: "el" | "en"; event?: LossEvent; heading?: "h2" | "p" }) {
    const band = lossBandCopy[locale]
    return (
        // One band on several pages, like the pricing one under it.
        <section data-shell={event ? "" : undefined} className="px-6 py-14 lg:px-12 lg:py-20">
            <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-12 gap-y-6 rounded-2xl bg-primary-soft p-6 sm:p-10">
                <div className="min-w-0 max-w-prose flex-1 basis-72">
                    {event && <p className="mb-2 font-semibold text-primary">{band.names[event]}</p>}
                    <Heading className="text-h2 font-semibold leading-tight tracking-tight text-foreground">{band.title}</Heading>
                    <p className="mt-3 text-body-lg leading-relaxed text-foreground">{band.lead}</p>
                </div>
                <Link href={lossTestHref(locale, event)} className="pw-primary-button pw-btn-lg max-sm:w-full">{band.open}<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
            </div>
        </section>
    )
}
