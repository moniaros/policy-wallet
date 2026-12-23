"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowRight } from "lucide-react"
import { formatCurrency } from "@/lib/i18n/format"
import { retentionScenario, windows, type Horizon, type ExpirySummary } from "@/lib/intelligence/renewal-value"
import s from "./market.module.css"

export function RenewalPlanner({ expiry, language, initialDays = 30 }: { initialDays?: Horizon; expiry: ExpirySummary[]; language: "el" | "en" }) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const eur = (cents: number) => formatCurrency(cents / 100, language, { decimals: 2 })
    const [days, setDays] = useState<Horizon>(initialDays)
    const [current, setCurrent] = useState("")
    const [target, setTarget] = useState("")
    const row = expiry.find(r => r.days === days)
    if (!row) return null
    const result = retentionScenario(row.cents, current, target)
    const timeframe = t("Διάστημα ανανέωσης", "Renewal window")
    return (
        <article className={s.panel} id="renewal-planner" data-private="" data-sentry-block="">
            <div className={s.heading}>
                <div>
                    <p className={s.kicker}>{t("Προγραμματισμός γραφείου", "Agency planning")}</p>
                    <h2>{t("Τι αξία έχουν οι επόμενες ανανεώσεις;", "How much premium is coming up for renewal?")}</h2>
                </div>
                <label>{timeframe}
                    <select value={days} onChange={e => setDays(Number(e.target.value) as Horizon)}>
                        {windows.map(n => <option key={n} value={n}>{n} {t("ημέρες", "days")}</option>)}
                    </select>
                </label>
            </div>
            <div className={s.metrics} aria-live="polite">
                <div><span>{t("Ασφαλιστήρια που λήγουν", "Policies expiring")}</span><b>{row.count}</b></div>
                <div><span>{t("Με γνωστό ποσό σε ευρώ", "With a known euro amount")}</span><b>{row.priced} / {row.count}</b></div>
                <div><span>{t("Ασφάλιστρα περιόδου", "Term premiums")}</span><b>{row.priced ? eur(row.cents) : "—"}</b></div>
            </div>
            {row.leading.length > 0 && <div className={s.exposure}>
                <strong>{t("Μεγαλύτερα ποσά ανά ασφαλιστική", "Largest amounts by named insurer")}</strong>
                {row.leading.map(item => <div key={item.insurer}>
                    <span>{item.insurer}</span>
                    <b>{eur(item.cents)}</b>
                    <div aria-hidden="true"><i style={{ width: (100 * item.cents / row.cents) + "%" }} /></div>
                </div>)}
            </div>}
            {row.priced > 0 ? <>
                <p>{t("Δοκιμάστε δύο ποσοστά διατήρησης επί των ασφαλίστρων. Το σενάριο υποθέτει ίδιες τιμές. Τα ποσά αφορούν τη διάρκεια κάθε ασφαλιστηρίου και δεν αποτελούν προμήθειες.",
                    "Compare two premium retention rates, assuming unchanged prices. Each amount covers its policy term. No commission is implied.")}</p>
                <div className={s.fields}>
                    <label>{t("Βασικό σενάριο (%)", "Baseline retention (%)")}
                        <input autoComplete="off" inputMode="decimal" placeholder="0–100" value={current} onChange={e => setCurrent(e.target.value)} />
                    </label>
                    <label>{t("Στόχος διατήρησης (%)", "Target retention (%)")}
                        <input autoComplete="off" inputMode="decimal" placeholder="0–100" value={target} onChange={e => setTarget(e.target.value)} />
                    </label>
                </div>
                <div aria-live="polite">
                    {result ? <div className={s.metrics}>
                        <div><span>{t("Βασικό σενάριο", "Baseline")}</span><b>{eur(result.base)}</b></div>
                        <div><span>{t("Στον στόχο", "At target")}</span><b>{eur(result.target)}</b></div>
                        <div><span>{t("Διαφορά ασφαλίστρων", "Premium difference")}</span><b>{result.difference > 0 ? "+" : ""}{eur(result.difference)}</b></div>
                    </div> : <p>{current && target
                        ? t("Χρησιμοποιήστε τιμές από 0 έως 100 με έως δύο δεκαδικά.", "Enter values from 0 to 100 with up to two decimals.")
                        : t("Οι υποθέσεις μένουν σε αυτήν τη σελίδα και δεν περιλαμβάνονται στην εξαγωγή.", "Assumptions stay on this page and are excluded from exports.")}</p>}
                </div>
            </> : <p>{row.count
                ? t("Δεν υπάρχουν επιβεβαιωμένα ποσά σε ευρώ για τις λήξεις της περιόδου.", "No confirmed euro amounts are available for this window.")
                : t("Δεν βρέθηκαν λήξεις στην περίοδο. Δοκιμάστε μεγαλύτερο διάστημα.", "No policies expire in this window. Try a longer period.")}</p>}
            <Link href={"/renewals?days=" + days} prefetch={false} className={s.textLink}>
                {t("Καταγεγραμμένες ανανεώσεις", "Tracked renewals")} · {days} {t("ημέρες", "days")} <ArrowRight size={16} aria-hidden />
            </Link>
            <p>{t("Περιλαμβάνονται και οι σημερινές λήξεις. Η λίστα ανανεώσεων εμφανίζει μόνο τις υποθέσεις που παρακολουθείτε.", "The window includes policies expiring today. The renewals list shows only tracked cases.")}</p>
        </article>
    )
}
