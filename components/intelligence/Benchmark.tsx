"use client"
import { useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import type { Portfolio } from "@/lib/intelligence/portfolio"
import { classes, createMarket, type MarketEdition, sectors, type Locale, type Series } from "@/lib/intelligence/market"
import type { Horizon } from "@/lib/intelligence/renewal-value"
import { RenewalPlanner } from "./RenewalPlanner"
import s from "./market.module.css"

export function Benchmark({
    edition,
    language,
    book,
    horizon,
}: {
    horizon?: Horizon
    edition: MarketEdition
    language: Locale
    book: Portfolio | null
}) {
    const { marketFormat, compareBook, measures } = createMarket(edition)
    const { t, eur, amount, pct, number, period, title } = marketFormat(language)
    const [line, setLine] = useState<Series>("total")
    const [months, setMonths] = useState(edition.through)
    const [previous, setPrevious] = useState("")
    const [current, setCurrent] = useState("")
    const read = (str: string) => (/^\d+(?:[.,]\d{1,2})?$/.test(str.trim()) ? Number(str.trim().replace(",", ".")) : NaN)
    const result = compareBook(line, months, read(previous), read(current))
    const market = measures(line, months)
    const reset = () => {
        setPrevious("")
        setCurrent("")
    }
    return (
        <section id="benchmark" className={s.private} data-sentry-block="" data-private="">
            <article className={s.panel}>
                <p className={s.kicker}>{t("Ιδιωτική προβολή", "Private view")}</p>
                <h2>{t("Το χαρτοφυλάκιό σας σήμερα", "Your in-force book today")}</h2>
                {book === null ? (
                    <p>
                        {t(
                            "Τα στοιχεία του χαρτοφυλακίου δεν είναι διαθέσιμα τώρα.",
                            "Portfolio data is temporarily unavailable.",
                        )}
                    </p>
                ) : book.policyCount === 0 ? (
                    <p>
                        {t(
                            "Δεν βρέθηκαν ενεργά ασφαλιστήρια με επιβεβαιωμένη διάρκεια στα οποία έχετε πρόσβαση.",
                            "No accessible in-force policies with a known term were found.",
                        )}
                    </p>
                ) : (
                    <>
                        <div className={s.metrics}>
                            <div>
                                <span>{t("Ενεργά ασφαλιστήρια", "In force")}</span>
                                <b>{book.policyCount}</b>
                            </div>
                            <div>
                                <span>{t("Λήξεις σε 30 ημέρες", "Expiring in 30 days")}</span>
                                <b>{book.expiring}</b>
                            </div>
                            <div>
                                <span>{t("Καταγεγραμμένα ασφάλιστρα", "Recorded premiums")}</span>
                                <b>{book.measured ? amount(book.premiums) : "—"}</b>
                            </div>
                            <div>
                                <span>{book.top ?? t("Συγκέντρωση", "Concentration")}</span>
                                <b>{book.concentration === null ? "—" : number(book.concentration) + "%"}</b>
                            </div>
                        </div>
                        <p>
                            {book.measured} / {book.policyCount} ·{" "}
                            {t(
                                "Η συγκέντρωση δείχνει το μερίδιο της μεγαλύτερης εταιρείας στα γνωστά ασφάλιστρα σε ευρώ με αναγνωρισμένη εταιρεία. Τα ποσά αφορούν τη διάρκεια κάθε ασφαλιστηρίου.",
                                "Concentration is the largest insurer’s share of recorded euro premiums with a named insurer. Amounts cover each policy’s own term.",
                            )}
                        </p>
                    </>
                )}
                {book && book.unknownDuration > 0 && (
                    <p>
                        {t("Χωρίς γνωστή διάρκεια", "Unknown term")} · {book.unknownDuration}
                    </p>
                )}
                <div className={s.actions}>
                    <Link href="/insights" className={s.textLink}>
                        {t("Ανάλυση χαρτοφυλακίου", "Portfolio insights")} <ArrowRight size={15} />
                    </Link>
                    {book && book.policyCount > 0 ? (
                        <a href="#renewal-planner" className={s.textLink}>
                            {t("Σχεδιασμός ανανεώσεων", "Plan renewals")} <ArrowRight size={15} />
                        </a>
                    ) : (
                        <Link href="/customers" className={s.textLink}>
                            {t("Πελάτες γραφείου", "Agency clients")} <ArrowRight size={15} />
                        </Link>
                    )}
                </div>
            </article>
            {book?.expiry && book.policyCount > 0 && <RenewalPlanner key={horizon} initialDays={horizon} expiry={book.expiry} language={language} />}
            <article id="compare-book" className={s.panel}>
                <p className={s.kicker}>{t("Ιδιωτικός υπολογισμός", "Private calculation")}</p>
                <h2>{t("Πώς μεταβλήθηκε η παραγωγή σας σε σχέση με την αγορά;", "Benchmark your growth")}</h2>
                <p>
                    {t(
                        "Επιλέξτε κλάδο και περίοδο. Συμπληρώστε τα εγγεγραμμένα ασφάλιστρα του γραφείου σας για τους ίδιους μήνες κάθε έτους. Τα ποσά μένουν στη σελίδα και εξαιρούνται από την εξαγωγή και την εκτύπωση.",
                        "Enter total written premiums for the same line and months in both years. Amounts stay on this page and are excluded from exports and printing.",
                    )}
                </p>
                <div className={s.fields}>
                    <label>
                        {t("Κλάδος σύγκρισης", "Benchmark line")}
                        <select
                            value={line}
                            onChange={(e) => {
                                setLine(e.target.value as Series)
                                reset()
                            }}
                        >
                            {[...sectors, ...classes].map((key) => (
                                <option key={key} value={key}>
                                    {title(key)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        {t("Περίοδος σύγκρισης", "Benchmark period")}
                        <select
                            value={months}
                            onChange={(e) => {
                                setMonths(Number(e.target.value))
                                reset()
                            }}
                        >
                            {Array.from({ length: edition.through }, (_, i) => (
                                <option key={i} value={i + 1}>
                                    {period(i + 1)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        {period(months, 2025)} (€)
                        <input
                            autoComplete="off"
                            inputMode="decimal"
                            maxLength={16}
                            value={previous}
                            onChange={(e) => setPrevious(e.target.value)}
                        />
                    </label>
                    <label>
                        {period(months)} (€)
                        <input
                            autoComplete="off"
                            inputMode="decimal"
                            maxLength={16}
                            value={current}
                            onChange={(e) => setCurrent(e.target.value)}
                        />
                    </label>
                </div>
                <div className={s.metrics} aria-live="polite">
                    <div>
                        <span>{t("Αγορά", "Market")}</span>
                        <b>{pct(market.growth, 2)}</b>
                    </div>
                    <div>
                        <span>{t("Δική σας μεταβολή", "Your growth")}</span>
                        <b>{result ? pct(result.own, 2) : "—"}</b>
                    </div>
                    <div>
                        <span>{t("Διαφορά", "Growth gap")}</span>
                        <b>{result ? number(result.gap, 2) + t(" μ.π.", " pp") : "—"}</b>
                    </div>
                </div>
                {result ? (
                    <p>
                        {t("Παραγωγή για τον ίδιο ρυθμό με την αγορά", "Premiums at market pace")}{" "}
                        <strong>{eur(result.target)}</strong> ·{" "}
                        {read(current) >= result.target
                            ? t("Κάλυψη στόχου", "At or above target")
                            : t("Υπόλοιπο για τον στόχο", "Shortfall")}{" "}
                        <strong>{eur(Math.abs(result.target - read(current)))}</strong>
                    </p>
                ) : (
                    <p role="status">
                        {market.growth === null
                            ? t(
                                  "Η αγορά δεν έχει θετική βάση σύγκρισης.",
                                  "The market has no positive base for comparison.",
                              )
                            : previous && current
                              ? t(
                                    "Ελέγξτε τα ποσά χωρίς διαχωριστικά χιλιάδων. Το πρώτο πρέπει να είναι θετικό.",
                                    "Use amounts without thousands separators and a positive first amount.",
                                )
                              : t(
                                    "Χρησιμοποιήστε το ίδιο είδος ασφαλίστρων και στις δύο περιόδους.",
                                    "Use the same premium definition for both periods.",
                                )}
                    </p>
                )}
                <div className={s.actions}>
                    <button type="button" className="pw-secondary-button" onClick={reset}>
                        {t("Καθαρισμός ποσών", "Clear amounts")}
                    </button>
                    <a className={s.textLink} href={edition.csv}>
                        {t("Πηγή ΕΑΕΕ", "EAEE source")} ↗
                    </a>
                </div>
            </article>
        </section>
    )
}
