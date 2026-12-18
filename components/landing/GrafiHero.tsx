"use client"

import { rememberLandingEmail } from "@/lib/auth/landing-email"
import { HeroVideo } from "./HeroVideo"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowDown, ArrowRight, Bell, BriefcaseBusiness, CalendarDays, Car, FileSearch, Lightbulb, Wallet, X } from "lucide-react"
import { CTA_REASSURANCE, HERO_EMAIL_CTA, HERO_SUBHEAD, PRIMARY_ACTION, PROMISE, pick, type MarketingLocale } from "@/lib/marketing/positioning"
import { authHref, localizeHref } from "@/lib/seo/locale-links"
import { EmailCapture } from "@/src/design-system"
import { presentationCopy } from "@/lib/i18n/presentation"
import { firstLook } from "@/lib/marketing/first-look"
import { formatCurrency } from "@/lib/i18n/format"

export function GrafiHero({ locale, professional = false, onSelectRole }: {
    locale: MarketingLocale
    professional?: boolean
    onSelectRole?: (professional: boolean) => void
}) {
    const router = useRouter()
    const copy = presentationCopy[locale]
    const c = firstLook[locale]
    const dialog = useRef<HTMLDialogElement>(null)
    const [previewOpen, setPreviewOpen] = useState(false)
    const [alternate, setAlternate] = useState(false)
    const Icon = professional ? alternate ? FileSearch : CalendarDays : alternate ? Bell : Car
    const AppIcon = professional ? BriefcaseBusiness : Wallet
    const money = (value: number) => formatCurrency(value, locale)
    const example = professional ? alternate ? {
        title: c.priority, note: c.priorityNote, lines: [[c.clause, c.condition], [c.pending, c.missing]], tip: c.followUp,
    } : {
        title: c.agenda, note: c.agendaNote, lines: [[c.client, c.home, c.expires], [c.clientB, c.car, c.later]], tip: c.question,
    } : alternate ? {
        title: c.perk, note: c.health, lines: [[c.frequency, c.yearly], [c.date, c.exampleDate]], tip: c.perkTakeaway,
    } : {
        title: c.shared, note: c.sharedNote,
        lines: [[c.first, money(700), money(50)], [c.second, money(500), money(100)]], tip: c.sharedTakeaway,
    }

    return (
        <section className="pw-public-hero">
            <div className="pw-public-hero-grid">
                <div className="pw-public-hero-copy">
                    <div className="pw-role-switch" role="group" aria-label={c.roles}>
                        {[c.personal, c.professional].map((label, index) => (
                            <button key={label} type="button" aria-pressed={professional === Boolean(index)}
                                onClick={() => { onSelectRole?.(Boolean(index)); setAlternate(false) }}>{label}</button>
                        ))}
                    </div>
                    <h1 data-personal={professional ? undefined : ""} className="max-w-[23ch] font-bold">
                        {professional ? c.agentLead : pick(PROMISE.lead, locale)}{" "}
                        <span>{professional ? c.agentAccent : pick(PROMISE.accent, locale)}</span>
                    </h1>
                    <p className="mt-4 max-w-[48ch] text-g-body-lg">{professional ? c.agentBody : pick(HERO_SUBHEAD, locale)}</p>
                    <div className="mt-6 max-w-lg">
                        {professional ? <div className="flex flex-wrap items-center gap-3">
                            <Link href={localizeHref("/solutions/agents", locale)} className="pw-primary-button">{c.agentLink}<ArrowRight aria-hidden className="size-4" /></Link>
                            <Link href={authHref("/auth/signup?role=agent&source=landing_hero", locale)} className="pw-demo-link">{c.agentStart}</Link>
                        </div> : null}
                        <div hidden={professional}>
                            <EmailCapture
                                label={copy.emailLabel}
                                cta={pick(HERO_EMAIL_CTA, locale)}
                                formAriaLabel={pick(PRIMARY_ACTION, locale)}
                                onSubmit={(email) => {
                                    rememberLandingEmail(email)
                                    router.push(authHref("/auth/signup/policyholder?source=landing_hero", locale))
                                }}
                            />
                            <p className="mt-3 text-sm">{pick(CTA_REASSURANCE, locale)}</p>
                            <Link href="#reading-demo" className="pw-demo-link">{copy.demoLink}<ArrowDown aria-hidden className="size-4" /></Link>
                        </div>
                    </div>
                </div>
                <div className="pw-public-hero-media">
                    <HeroVideo locale={locale} suspended={previewOpen} />
                </div>
                <button className="pw-sample-launch" type="button" aria-haspopup="dialog"
                    onClick={() => {
                        dialog.current?.showModal()
                        setPreviewOpen(true)
                    }}>
                    <AppIcon aria-hidden size={24} />
                    <span><small>{professional ? c.agentSample : c.sample}</small>
                        <strong>{professional ? c.previewAgenda : c.previewOverlap}</strong>
                    </span>
                    <ArrowRight aria-hidden size={20} />
                </button>
                <dialog className="pw-example" ref={dialog} aria-labelledby="sample-heading"
                    onClose={() => { setPreviewOpen(false); setAlternate(false) }}>
                    <div className="pw-example-top">
                        <AppIcon size={20} aria-hidden />
                        <h2 id="sample-heading">{professional ? c.agentSample : c.sample}</h2>
                        <button type="button" aria-label={c.close} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
                    </div>
                    <div className="pw-example-body">
                        <div className="pw-example-switch" role="group" aria-label={c.examples}>
                            {(professional ? [c.upcoming, c.review] : [c.compare, c.reminder]).map((label, index) =>
                                <button key={label} type="button" aria-pressed={alternate === Boolean(index)} onClick={() => setAlternate(Boolean(index))}>{label}</button>)}
                        </div>
                        <div aria-live="polite" aria-atomic="true">
                            <div className="pw-example-title"><Icon size={24} aria-hidden /><div><strong>{example.title}</strong><p>{example.note}</p></div></div>
                            <table>
                                {!professional && !alternate && <thead><tr><td /><th scope="col">{c.limit}</th><th scope="col">{c.excess}</th></tr></thead>}
                                <tbody>{example.lines.map(([name, ...terms]) => <tr key={name}><th scope="row">{name}</th>{terms.map(term => <td key={term}>{term}</td>)}</tr>)}</tbody>
                            </table>
                            <p className="pw-example-tip"><Lightbulb aria-hidden size={19} />{example.tip}</p>
                        </div>
                    </div>
                </dialog>
            </div>
        </section>
    )
}
