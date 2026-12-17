import { subscriptionCopy } from "@/lib/subscription-copy"
import { siteConfig } from "@/lib/seo/site"

type Props = {
    language: string
    plan: string
    billing: "annual" | "monthly"
}

export function PlanContact({ language, plan, billing }: Props) {
    const locale = language === "el" ? "el" : "en"
    const period = subscriptionCopy.billing[billing][locale]
    const label = subscriptionCopy.billing.askAbout[locale].replace("{plan}", plan)
    const subject = encodeURIComponent(`PolicyWallet ${plan} · ${period}`)
    return (
        <a
            href={`mailto:${siteConfig.contactEmail}?subject=${subject}`}
            className="mt-2 flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-xl border border-primary px-3 py-2 text-sm font-semibold text-primary hover:underline dark:text-mint"
        >
            {label}
            <span className="text-caption font-normal">{siteConfig.contactEmail}</span>
        </a>
    )
}
