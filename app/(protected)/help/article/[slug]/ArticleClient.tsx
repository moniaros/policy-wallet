"use client"

import { useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'
import { helpArticles } from '@/lib/help-content'
import { WorkspacePage } from '@/components/ui/WorkspacePage'
import { ArrowLeft, Clock, Share2, Printer, ThumbsUp, ThumbsDown, ArrowRight } from 'lucide-react'
import { siteConfig } from '@/lib/seo/site'
import type { HelpAudience } from '@/lib/help-audience'

export function ArticleClient({ audience }: { audience: HelpAudience }) {
    const params = useParams()
    const { t, language } = useLanguage()
    const slug = params.slug as string
    const copy = t.help.article

    // Resolve the article in the active language (fallback to EN).
    const resolved = helpArticles[language]?.[slug] || helpArticles.en?.[slug]

    const [feedback, setFeedback] = useState<'up' | 'down' | null>(null)

    const recordFeedback = (value: 'up' | 'down') => {
        setFeedback(value)
        toast.success(copy.thanksFeedback)
    }

    async function onShareArticle() {
        const url = typeof window !== 'undefined' ? window.location.href : ''

        if (typeof navigator !== 'undefined' && navigator.share) {
            try {
                await navigator.share({
                    title: resolved?.title,
                    text: resolved?.subtitle,
                    url,
                })
            } catch (error) {
                // Dismissing the native share sheet rejects with AbortError.
                // Unhandled, that surfaced as a console error on every cancel —
                // a normal user action is not a failure, so it stays silent;
                // anything else falls through to the clipboard path below.
                if ((error as Error)?.name === 'AbortError') return
                if (navigator.clipboard && url) {
                    await navigator.clipboard.writeText(url)
                    toast.success(copy.linkCopied)
                }
            }
            return
        }

        if (typeof navigator !== 'undefined' && navigator.clipboard && url) {
            try {
                await navigator.clipboard.writeText(url)
                toast.success(copy.linkCopied)
            } catch (error) {
                console.error('[help/article] copy link failed', error)
                toast.error(copy.linkCopyFailed)
            }
        }
    }

    const back = (
        <Link href="/help" className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t.help.pageTitle}
        </Link>
    )

    if (!resolved) {
        return (
            <WorkspacePage title={copy.notFound} back={back}>
                <Link href="/help" className="pw-soft-button">{copy.backToHelp}</Link>
            </WorkspacePage>
        )
    }

    return (
        <WorkspacePage
            measure="wide"
            back={back}
            title={resolved.title}
            lead={resolved.subtitle}
        >
            <div className="flex flex-wrap items-center gap-3 text-caption font-medium text-muted-foreground">
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary dark:text-mint">{resolved.category}</span>
                <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {resolved.readTime}
                </span>
            </div>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
                <div className="min-w-0 space-y-4">
                    {/* No reveal-on-scroll: the text waited, blank, for the reader to
                        reach it, and stayed blank for anyone printing the guide. */}
                    <article className="pw-card pw-pad space-y-6">
                        {resolved.sections.map((section, idx) => (
                            <section key={idx}>
                                {section.heading && (
                                    <h2 className="mb-2 text-title font-semibold tracking-tight text-foreground">{section.heading}</h2>
                                )}
                                <p className="max-w-prose text-body leading-relaxed text-foreground">{section.text}</p>
                                {section.list && (
                                    <ul className="mt-3 max-w-prose list-disc space-y-2 pl-5 text-body leading-relaxed text-foreground marker:text-primary dark:marker:text-mint">
                                        {section.list.map((item, i) => <li key={i}>{item}</li>)}
                                    </ul>
                                )}
                                {section.note && (
                                    <p className="pw-subcard mt-3 p-4 text-sm leading-relaxed text-foreground">{section.note}</p>
                                )}
                            </section>
                        ))}
                    </article>

                    <div className="pw-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 print:hidden">
                        <p role="status" className="text-sm font-medium text-foreground">{feedback ? copy.thanksFeedback : copy.helpful}</p>
                        {!feedback && (
                            <div className="flex gap-2">
                                <button type="button" onClick={() => recordFeedback('up')} className="pw-soft-button">
                                    <ThumbsUp className="h-4 w-4" aria-hidden="true" /> {copy.yes}
                                </button>
                                <button type="button" onClick={() => recordFeedback('down')} className="pw-soft-button">
                                    <ThumbsDown className="h-4 w-4" aria-hidden="true" /> {copy.no}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <div className="min-w-0 space-y-4 lg:sticky lg:top-24 print:hidden">
                    <section className="pw-card pw-pad">
                        <h2 className="text-body-lg font-semibold tracking-tight text-foreground">{copy.actions}</h2>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Link href={audience === 'agent' ? '/customers' : '/wallet'} className="pw-soft-button">
                                {audience === 'agent' ? t.help.agent.openCustomers : t.help.openWallet}
                                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                            <button type="button" onClick={onShareArticle} className="pw-soft-button">
                                <Share2 className="h-4 w-4" aria-hidden="true" /> {copy.share}
                            </button>
                            <button type="button" onClick={() => window.print()} className="pw-soft-button">
                                <Printer className="h-4 w-4" aria-hidden="true" /> {copy.print}
                            </button>
                        </div>
                    </section>
                    <section className="pw-card pw-pad">
                        <h2 className="text-body-lg font-semibold tracking-tight text-foreground">{copy.personalizedHelp}</h2>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.supportDescription}</p>
                        <a href={`mailto:${siteConfig.contactEmail}`} className="pw-soft-button mt-3">{copy.contactSupport}</a>
                    </section>
                </div>
            </div>
        </WorkspacePage>
    )
}
