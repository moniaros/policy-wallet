"use client"

import { AssistancePhone } from "@/components/wallet/AssistancePhone"
import { useEffect, useState } from "react"
import { formatDate, formatDateTime } from "@/lib/i18n/format"
import { athensDate } from "@/lib/wellness/nudges"
import { WifiOff } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { displayPolicyNumber } from "@/lib/wallet/policy-identity"
import type { OfflineCardRow } from "@/lib/wallet/offline-card"
import type { OfflineCopy as SavedCopy } from "@/lib/wallet/offline-copy"

// A card saved before the row carried a title, a number and deadlines is still readable.
type SavedRow = Omit<OfflineCardRow, "title" | "policyNumber" | "deadlines"> & Partial<Pick<OfflineCardRow, "title" | "policyNumber" | "deadlines">>
type Card = { language?: "el" | "en"; generatedAt: string; rows: SavedRow[] }
type OfflineCopy = SavedCopy & { wallet: string }

/** Decided when the page opens: a policy can end while the card sits on the phone. */
const ended = (row: SavedRow) => !!row.endDate && row.endDate < athensDate(new Date())

function PolicyNumber({ label, value }: { label: string; value: string | null }) {
    return value ? <p className="text-caption text-foreground">{label} <strong>{value}</strong></p> : null
}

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

                <section className="mt-4 rounded-2xl border border-status-danger-edge bg-status-danger-tint p-3">
                    <h2 className="text-sm font-semibold text-status-danger">{copy.emergency.title}</h2>
                    <ul className="mt-2 grid grid-cols-2 gap-2">
                        {copy.emergency.numbers.map(({ number, label }) => (
                            <li key={number}>
                                <a href={`tel:${number}`} className="block min-h-12 rounded-xl border border-status-danger-edge bg-card px-3 py-2 text-foreground">
                                    <span className="block font-semibold leading-tight tabular-nums">{number}</span>
                                    <span className="block text-caption leading-tight text-muted-foreground">{label}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>

                {card === undefined ? null : card === null || card.rows.length === 0 ? (
                    <p className="mt-4 text-sm text-muted-foreground">{copy.nothingCached}</p>
                ) : (
                    <>
                        <p className="mt-4 text-caption text-muted-foreground">{copy.asOf.replace("{when}", formatDateTime(card.generatedAt, locale))}</p>
                        <ul className="mt-3 space-y-3">
                            {[...card.rows].sort((a, b) => Number(ended(a)) - Number(ended(b))).map((row) => (
                                <li key={row.id} className="pw-subcard p-3">
                                    {row.title && <p className="font-semibold text-foreground">{row.title[locale]}</p>}
                                    <p className={row.title ? "text-caption text-muted-foreground" : "font-semibold text-foreground"}>{row.insurer ?? copy.unknownInsurer} · {row.branch[locale]}</p>
                                    <PolicyNumber label={copy.policyNumber} value={displayPolicyNumber(row.policyNumber)} />
                                    {row.endDate && <p className={ended(row) ? "text-caption font-semibold text-status-danger" : "text-caption text-muted-foreground"}>{(ended(row) ? copy.endedOn : copy.endsOn).replace("{date}", formatDate(row.endDate, locale))}</p>}
                                    <ul className="mt-2 space-y-1">
                                        {row.phones.map((phone) => (
                                            <li key={phone.kind}>
                                                <AssistancePhone label={copy.kinds[phone.kind]} number={phone.number} />
                                            </li>
                                        ))}
                                    </ul>
                                    {!!row.deadlines?.[locale].length && (
                                        <div className="mt-2 text-caption text-foreground">
                                            <p className="font-semibold">{copy.deadline}</p>
                                            {row.deadlines[locale].map((text) => <p key={text}>{text}</p>)}
                                        </div>
                                    )}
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
                <details className="mt-4 border-t border-border pt-2">
                    <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold">{copy.steps.title}</summary>
                    <p className="text-caption text-muted-foreground">{copy.steps.source}</p>
                    <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
                        {copy.steps.items.map((step) => <li key={step}>{step}</li>)}
                    </ol>
                </details>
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
