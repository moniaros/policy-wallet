import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { policyholderExamples, samplePremiums } from "@/lib/i18n/policyholder-examples"
import { localizeHref, type MarketingLocale } from "@/lib/seo/locale-links"

export function PolicyholderExamples({ locale, detailed = false }: { locale: MarketingLocale; detailed?: boolean }) {
    const c = policyholderExamples[locale]
    const title = "text-h3 font-semibold tracking-tight text-foreground"
    const body = "mt-3 max-w-prose text-body leading-relaxed text-muted-foreground"
    const link = "mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline decoration-current/40 underline-offset-4 hover:decoration-current"
    const money = new Intl.NumberFormat(locale === "el" ? "el-GR" : "en-IE", {
        style: "currency", currency: "EUR", maximumFractionDigits: 0, minimumFractionDigits: 0,
    })

    return <section aria-labelledby="policyholder-examples" className="bg-muted/50 px-6 py-14 md:px-12 lg:py-20">
        <div className="mx-auto max-w-page">
            <h2 id="policyholder-examples" className="max-w-3xl text-h2 font-semibold leading-tight tracking-tight text-foreground">{c.heading}</h2>
            <p className="mt-3 text-body text-muted-foreground">{c.sample}</p>
            <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
                <article id="claims-guide" tabIndex={-1} className="scroll-mt-32 border-t border-border pt-5">
                    <h3 className={title}>{c.claims}</h3>
                    <p className={body}>{c.incident}</p>
                    <p className={body}>{c.firstStep}</p>
                    {detailed && <p className={body}>{c.contact}</p>}
                    <p className="mt-5 text-body font-medium text-foreground">{c.filing}</p>
                    {!detailed && <Link className={link} href={localizeHref("/product#claims-guide", locale)}>{c.claimsLink}<ArrowRight aria-hidden size={18}/></Link>}
                </article>
                <article id="renewal-comparison" tabIndex={-1} className="scroll-mt-32 border-t border-border pt-5">
                    <h3 className={title}>{c.renewal}</h3>
                    <p className={body}>{c.cost}</p>
                    <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
                        {samplePremiums.map((amount, i) => <div key={c.amounts[i]}>
                            <dt className="text-sm text-muted-foreground">{c.amounts[i]}</dt>
                            <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">{i === 2 ? "+" : ""}{money.format(amount)}</dd>
                        </div>)}
                    </dl>
                    <p className={body}>{c.compare}</p>
                    {detailed ? <p className={body}>{c.silence}</p> : <Link className={link} href={localizeHref("/product#renewal-comparison", locale)}>{c.renewalLink}<ArrowRight aria-hidden size={18}/></Link>}
                </article>
            </div>
        </div>
    </section>
}
