"use client"

import { AssistancePhone } from "@/components/wallet/AssistancePhone"
import { useEffect, useState } from "react"
import { formatDate, formatDateTime } from "@/lib/i18n/format"
import { WifiOff } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { Translations } from "@/contexts/LanguageContext"
import type { OfflineCardRow } from "@/lib/wallet/offline-card"

type Card = { language?: "el" | "en"; generatedAt: string; rows: OfflineCardRow[] }
type OfflineCopy = Translations["offline"] & { wallet: string }

/**
 * Reads the card the service worker cached. No fetch to the server: this page
 * exists for the moment there is none. The age of the numbers is stated.
 */
export function OfflineClient({ copy: copies }: { copy: { el: OfflineCopy; en: OfflineCopy } }) {
    const { language } = useLanguage()
    const [card, setCard] = useState<Card | null | undefined>(undefined)

    const [chosen, setChosen] = useState<"el" | "en" | null>(null)
    const locale = chosen ?? card?.language ?? (language === "en" ? "en" : "el")
    const copy = copies[locale]

    useEffect(() => {
        const lang = new URLSearchParams(location.search).get("lang")
        if (lang === "en" || lang === "el") setChosen(lang)
        // A pending read must never restore a card cleared in another tab.
        let revision = 0
        async function load() {
            const read = ++revision
            try {
                const cached = await caches.match("/api/v1/me/offline-card")
                const payload = cached ? await cached.json() : null
                if (read === revision) setCard(payload?.data ?? null)
            } catch {
                if (read === revision) setCard(null)
            }
        }
        function onMessage(event: MessageEvent) {
            if (event.data?.type === "OFFLINE_CARD_CLEARED") {
                revision++
                setCard(null)
            } else if (event.data?.type === "OFFLINE_CARD_SAVED") {
                void load()
            }
        }
        // Also re-read on return from history or a suspended tab, which can
        // miss a worker message while the page is frozen.
        navigator.serviceWorker?.addEventListener("message", onMessage)
        window.addEventListener("pageshow", load)
        window.addEventListener("focus", load)
        void load()
        return () => {
            revision++
            navigator.serviceWorker?.removeEventListener("message", onMessage)
            window.removeEventListener("pageshow", load)
            window.removeEventListener("focus", load)
        }
    }, [])

    return (
        <main lang={locale} className="mx-auto w-full max-w-md px-4 py-10">
            <div className="pw-card pw-pad">
                <div className="flex items-center justify-between gap-3">
                    <span className="pw-card-chip" aria-hidden="true"><WifiOff className="h-4 w-4" strokeWidth={1.75} /></span>
                    <button className="pw-soft-button ml-auto" type="button" lang={locale === "el" ? "en" : "el"}
                        onClick={() => setChosen(locale === "el" ? "en" : "el")}>
                        {locale === "el" ? "English" : "Ελληνικά"}
                    </button>
                </div>
                <h1 className="mt-3 text-title font-semibold text-foreground">{copy.title}</h1>
                <p className="mt-2 text-sm text-muted-foreground">{copy.intro}</p>

                {card === undefined ? null : card === null || card.rows.length === 0 ? (
                    <p className="mt-4 text-sm text-muted-foreground">{copy.nothingCached}</p>
                ) : (
                    <>
                        <p className="mt-4 text-caption text-muted-foreground">{copy.asOf.replace("{when}", formatDateTime(card.generatedAt, locale))}</p>
                        <ul className="mt-3 space-y-3">
                            {card.rows.map((row) => (
                                <li key={row.id} className="pw-subcard p-3">
                                    <p className="font-semibold text-foreground">{row.insurer ?? copy.unknownInsurer} · {row.branch[locale]}</p>
                                    {row.endDate && <p className="text-caption text-muted-foreground">{copy.endsOn.replace("{date}", formatDate(row.endDate, locale))}</p>}
                                    <ul className="mt-2 space-y-1">
                                        {row.phones.map((phone) => (
                                            <li key={phone.kind}>
                                                <AssistancePhone label={copy.kinds[phone.kind]} number={phone.number} />
                                            </li>
                                        ))}
                                    </ul>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                {card?.rows.some((r) => r.phones.some((p) => p.kind === "insurer")) && (
                    <p className="mt-4 text-caption text-muted-foreground">{copy.insurerNote}</p>
                )}
                {card && card.rows.length > 0 && (
                    <p className="mt-4 text-caption text-muted-foreground">{copy.retryHint}</p>
                )}
                {/* Offline recovery needs a document navigation. A client-side route fetch
                    cannot receive the worker's standalone HTML fallback. */}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a className="pw-primary-button mt-3 inline-flex min-h-11 w-full items-center justify-center" href="/wallet">
                    {copy.wallet}
                </a>
            </div>
        </main>
    )
}
