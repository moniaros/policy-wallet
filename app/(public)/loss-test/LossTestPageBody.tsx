import { LoBPageShell } from "@/components/landing/LoBPageShell"
import { LossCheck } from "@/components/loss-check/LossCheck"
import { lossCheckCopy } from "@/lib/i18n/loss-check"

/** The signed-in loss test, for someone who has no account and no policy at hand. */
export function LossTestPageBody({ locale }: { locale: "el" | "en" }) {
    const copy = lossCheckCopy[locale]
    return (
        <LoBPageShell locale={locale}>
            <div className="px-6 pb-20 lg:px-12">
                <div className="mx-auto max-w-page">
                    <header className="mb-10 max-w-[820px]">
                        <h1 className="mb-4 text-balance text-h1 font-semibold leading-[1.05] tracking-[-0.03em] text-foreground lg:text-display">{copy.title}</h1>
                        <p className="text-lead leading-relaxed text-muted-foreground">{copy.lead}</p>
                        <p className="mt-3 text-body text-muted-foreground">{copy.privacy}</p>
                    </header>
                    <LossCheck locale={locale} />
                    <section aria-labelledby="loss-how" className="mt-16">
                        <h2 id="loss-how" className="text-h2 font-semibold tracking-tight text-foreground">{copy.how.title}</h2>
                        <dl className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-3">
                            {copy.how.items.map(([name, text]) => (
                                <div key={name} className="border-t border-border pt-4">
                                    <dt className="text-title font-semibold text-foreground">{name}</dt>
                                    <dd className="mt-2 text-body-lg leading-relaxed text-muted-foreground">{text}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                </div>
            </div>
        </LoBPageShell>
    )
}
