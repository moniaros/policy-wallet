"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { ArrowDownToLine, ArrowUpRight, Printer, ChevronRight } from "lucide-react"
import {
    classes,
    deals,
    edition,
    exportRows,
    growth,
    marketFormat,
    measures,
    rankLines,
    sectors,
    watchlistLink,
    type Locale,
    type Ranking,
    type Series,
} from "@/lib/intelligence/market"
import { MarketChart } from "./MarketChart"
import s from "./market.module.css"

export function MarketReport({
    language,
    workspace = false,
    children,
    watchlist,
}: {
    language: Locale
    workspace?: boolean
    children?: ReactNode
    watchlist?: { table: Ranking; picked: string[] }
}) {
    const { t, title, pct, share, number, amount, month, period } = marketFormat(language)
    const [line, updateLine] = useState<Series>("total")
    const [months, setMonths] = useState(edition.through)
    const [shift, setShift] = useState(0)
    const [table, setTable] = useState<Ranking>(watchlist?.table ?? "T1")
    const [picked, setPicked] = useState<string[]>(watchlist?.picked ?? [])
    const [filtered, setFiltered] = useState(Boolean(watchlist?.picked.length))
    const selected = measures(line, months, shift)
    const market = measures("total", months)
    const ranks = edition.ranks[table]
    const rows = ranks.rows.filter((r) => !filtered || picked.includes(r.name))
    const executive = classes.map((key) => ({ key, ...measures(key, months) })).sort((a, b) => b.delta - a.delta)
    const leader = executive[0]
    const observations: [Series, string][] = [
        ["10", t("Αυτοκίνητο · αστική ευθύνη", "Motor · liability")],
        ["2", t("Υγεία · ασθένειες", "Health · sickness")],
        ["I", t("Ζωή · κλάδος I", "Life · class I")],
        ["III", t("Ζωή · συνδεδεμένη με επενδύσεις", "Life · unit-linked")],
        ["8", t("Περιουσία · πυρκαγιά και φυσικά στοιχεία", "Property · fire and natural forces")],
    ]
    const setLine = (key: Series) => {
        updateLine(key)
        setShift(0)
    }
    const jump = (key: Series) => {
        setLine(key)
        document.getElementById("market")?.focus()
    }
    const save = () => {
        const csv = exportRows(line, months, table, shift, language, filtered ? picked : undefined)
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = "PolicyWallet-" + line + "-" + months + "M-" + edition.year + "-" + table + ".csv"
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
    }
    const marketLink = (
        <a href={edition.csv} className={s.textLink}>
            {t("ΕΑΕΕ · Μηνιαία στοιχεία", "EAEE · Monthly data")} <ArrowUpRight size={15} />
        </a>
    )
    return (
        <div className={s.report}>
            <header className={s.heading}>
                <div>
                    <p className={s.kicker}>{workspace ? "PolicyWallet Intelligence" : "PolicyWallet Insights"}</p>
                    <h1>
                        {workspace
                            ? t("Η αγορά και το χαρτοφυλάκιό σας", "Market and portfolio")
                            : t("Η ασφαλιστική αγορά στην Ελλάδα", "Greek insurance market")}
                    </h1>
                    <p>
                        {t(
                            "Δημόσια στοιχεία έως τον Σεπτέμβριο του 2026. Οι κατατάξεις αφορούν το 2025.",
                            "Public data through September 2026. Insurer rankings cover 2025.",
                        )}
                    </p>
                </div>
                <div className={s.actions}>
                    <button type="button" className="pw-secondary-button" onClick={() => window.print()}>
                        <Printer size={16} />
                        {t("Εκτύπωση", "Print")}
                    </button>
                    <button type="button" onClick={save} className="pw-primary-button">
                        <ArrowDownToLine size={16} />
                        {t("Εξαγωγή CSV", "Export CSV")}
                    </button>
                </div>
            </header>
            <nav className={s.tabs} aria-label={t("Περιεχόμενα", "Contents")}>
                <a href="#market">{t("Παραγωγή", "Market")}</a>
                {workspace && <a href="#benchmark">{t("Χαρτοφυλάκιο", "Benchmark")}</a>}
                <a href="#observatories">{t("Κλάδοι", "Sectors")}</a>
                <a href="#rankings">{t("Εταιρείες", "Insurers")}</a>
                <a href="#outlook">{t("Πρόβλεψη", "Outlook")}</a>
                <a href="#transactions">{t("Συμφωνίες", "Deals")}</a>
                {workspace && <a href="#analyst">{t("Αναλυτής", "Analyst")}</a>}
                <a href="#sources">{t("Πηγές", "Sources")}</a>
            </nav>
            <section id="market" tabIndex={-1} className={s.split}>
                <div className={s.forest}>
                    <p className={s.eyebrow}>
                        {period(months)} · {title(line)}
                    </p>
                    <strong className={s.big}>{amount(selected.actual)}</strong>
                    <p>
                        {pct(selected.growth)} · {period(months, 2025)} {amount(selected.before)}
                    </p>
                    <MarketChart language={language} line={line} months={months} shift={shift} />
                    <p className={s.fine}>
                        {t(
                            "Η κάθετη γραμμή δείχνει τον επιλεγμένο μήνα. Η διακεκομμένη γραμμή δείχνει το σενάριο για το τελευταίο τρίμηνο.",
                            "The vertical marker shows the selected month. The dashed segment reflects the final-quarter scenario.",
                        )}
                    </p>
                </div>
                <div className={s.panel}>
                    <h2>{t("Σύγκριση περιόδων", "Compare periods")}</h2>
                    <label>
                        {t("Κλάδος", "Business line")}
                        <select value={line} onChange={(e) => setLine(e.target.value as Series)}>
                            {[...sectors, ...classes].map((key) => (
                                <option value={key} key={key}>
                                    {title(key)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        {t("Από Ιανουάριο έως", "From January through")}
                        <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                            {Array.from({ length: edition.through }, (_, i) => (
                                <option value={i + 1} key={i}>
                                    {month(i + 1)} 2026
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className={s.metrics}>
                        <div>
                            <span>{t("Μεταβολή", "Premium change")}</span>
                            <b>{amount(selected.delta)}</b>
                        </div>
                        <div>
                            <span>{t("Ποσοστό του δείγματος", "Share of survey")}</span>
                            <b>{share((100 * selected.actual) / market.actual)}</b>
                        </div>
                    </div>
                    <p>
                        {t("Μεγαλύτερη αύξηση στην αγορά", "Largest market increase")} ·{" "}
                        <button className={s.textLink} type="button" onClick={() => setLine(leader.key)}>
                            {title(leader.key)} {amount(leader.delta)}
                        </button>
                    </p>
                    {marketLink}
                </div>
            </section>
            <details className={s.panel}>
                <summary>
                    {title(line)} · {t("Ασφάλιστρα ανά μήνα", "Monthly premiums")} (€)
                </summary>
                <div className={s.scroll}>
                    <table>
                        <thead>
                            <tr>
                                <th>{t("Μήνας", "Month")}</th>
                                <th>2025</th>
                                <th>2026</th>
                                <th>{t("Μεταβολή", "Growth")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {edition.lines[line].current.slice(0, months).map((current, i) => {
                                const before = edition.lines[line].prior[i]
                                return (
                                    <tr key={i}>
                                        <th scope="row">{month(i + 1)}</th>
                                        <td>{number(before, 2)}</td>
                                        <td>{number(current, 2)}</td>
                                        <td>{pct(growth(current, before))}</td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </details>
            {children}
            <section id="observatories" className={s.panel}>
                <p className={s.kicker}>
                    {period(months)} · {t("Παρατηρητήριο", "Observatory")}
                </p>
                <h2>{t("Πώς κινήθηκαν οι κλάδοι", "How sectors changed")}</h2>
                <p>
                    {t(
                        "Επιλέξτε κλάδο για ανάλυση. Κάθε γραμμή αφορά τη συγκεκριμένη κατηγορία της ΕΑΕΕ.",
                        "Select a line for details. Each row covers the named EAEE class only.",
                    )}
                </p>
                <div className={s.observatory}>
                    {observations.map(([key, label]) => {
                        const m = measures(key, months)
                        return (
                            <button type="button" key={key} onClick={() => jump(key)}>
                                <span>{label}</span>
                                <b>{amount(m.actual)}</b>
                                <span>{pct(m.growth)}</span>
                                <ChevronRight size={16} />
                            </button>
                        )
                    })}
                </div>
                {marketLink}
            </section>
            <section id="rankings" className={s.panel}>
                <div className={s.heading}>
                    <div>
                        <p className={s.kicker}>Asfalistiki Agora · FY 2025</p>
                        <h2>{t("Οι δέκα πρώτες ασφαλιστικές", "Top ten insurers")}</h2>
                    </div>
                    <label>
                        {t("Πίνακας κατάταξης", "Ranking table")}
                        <select
                            value={table}
                            onChange={(e) => {
                                setTable(e.target.value as Ranking)
                                setPicked([])
                                setFiltered(false)
                            }}
                        >
                            {(Object.keys(rankLines) as Ranking[]).map((id) => (
                                <option value={id} key={id}>
                                    {title(rankLines[id])}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <p>
                    {t(
                        "Επιλέξτε τουλάχιστον δύο εταιρείες. Η κατάταξη παραμένει αυτή του εκδότη.",
                        "Select two or more insurers. Each keeps its published rank.",
                    )}
                </p>
                <div className={s.actions}>
                    <button
                        className="pw-secondary-button"
                        disabled={!filtered && picked.length < 2}
                        onClick={() => setFiltered(!filtered)}
                    >
                        {filtered
                            ? t("Όλες οι εταιρείες", "Show all")
                            : t("Σύγκριση", "Compare") + " (" + picked.length + ")"}
                    </button>
                    {workspace && picked.length >= 2 && (
                        <a href={watchlistLink(table, picked)} className={s.textLink}>
                            {t("Άνοιγμα λίστας για σελιδοδείκτη", "Open a bookmarkable watchlist")}
                        </a>
                    )}
                    {picked.length > 0 && (
                        <button
                            className={s.textLink}
                            onClick={() => {
                                setFiltered(false)
                                setPicked([])
                            }}
                        >
                            {t("Καθαρισμός", "Clear")}
                        </button>
                    )}
                </div>
                <div className={s.scroll} tabIndex={0} role="region" aria-label={title(rankLines[table])}>
                    <table>
                        <thead>
                            <tr>
                                <th>{t("Εταιρεία", "Insurer")}</th>
                                <th>FY 2024</th>
                                <th>FY 2025</th>
                                <th>{t("Μεταβολή", "Growth")}</th>
                                <th>{t("Μερίδιο", "Share")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.name}>
                                    <th scope="row">
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={picked.includes(r.name)}
                                                onChange={(e) => {
                                                    setPicked(
                                                        e.target.checked
                                                            ? [...picked, r.name]
                                                            : picked.filter((n) => n !== r.name),
                                                    )
                                                    if (!e.target.checked) setFiltered(false)
                                                }}
                                            />
                                            {r.rank}. {r.name}
                                        </label>
                                    </th>
                                    <td>{r.prior === null ? "—" : amount(r.prior)}</td>
                                    <td>
                                        <strong>{amount(r.value)}</strong>
                                    </td>
                                    <td>{pct(growth(r.value, r.prior))}</td>
                                    <td>{share(100 * r.share)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className={s.note}>
                    {table === "T1"
                        ? t(
                              "Το μερίδιο υπολογίζεται με βάση την εκτίμηση της συνολικής αγοράς του εκδότη. Τα ασφάλιστρα περιλαμβάνουν τα δικαιώματα ασφαλιστηρίων.",
                              "Shares use the publisher’s estimated market total. Premiums include policy fees.",
                          )
                        : t(
                              "Τα μερίδια αφορούν τον επιλεγμένο κλάδο και ακολουθούν τη στρογγυλοποίηση του εκδότη.",
                              "Shares refer to the selected line and retain the publisher’s rounding.",
                          )}{" "}
                    {t(
                        "Η παύλα δηλώνει ότι δεν υπάρχει συγκρίσιμο ποσό. Η ετήσια έρευνα έχει διαφορετική βάση από το εννεάμηνο της ΕΑΕΕ.",
                        "A dash means no comparable amount. The annual survey uses a separate reporting basis from the EAEE nine-month data.",
                    )}
                </p>
                <a className={s.textLink} href={ranks.url}>
                    Asfalistiki Agora · {title(rankLines[table])} <ArrowUpRight size={15} />
                </a>
            </section>
            <section id="outlook" className={s.panel}>
                <p className={s.kicker}>{t("Ετήσια εκτίμηση", "Annual estimate")} · FY 2026</p>
                <h2>{title(line)}</h2>
                <p>
                    {t(
                        "Τα στοιχεία Ιανουαρίου–Σεπτεμβρίου παραμένουν σταθερά ανεξάρτητα από τον μήνα σύγκρισης. Μεταβάλετε μόνο την εκτίμηση του τελευταίου τριμήνου.",
                        "January–September stays fixed regardless of the comparison month. Change only the October–December estimate.",
                    )}
                </p>
                <div className={s.metrics}>
                    <div>
                        <span>{t("Δημοσιευμένο εννεάμηνο", "Reported nine months")}</span>
                        <b>{amount(selected.reported)}</b>
                    </div>
                    <div>
                        <span>{t("Βασική εκτίμηση έτους", "Full-year baseline")}</span>
                        <b>{amount(selected.base)}</b>
                    </div>
                    <div aria-live="polite">
                        <span>{t("Σενάριο έτους", "Full-year scenario")}</span>
                        <b>{amount(selected.scenario)}</b>
                        <span>{pct(selected.change)} vs FY 2025</span>
                    </div>
                </div>
                {selected.balance > 0 ? (
                    <>
                        <label>
                            {t("Μεταβολή εκτίμησης τριμήνου", "Quarterly adjustment")} · {pct(shift)}
                            <input
                                type="range"
                                min={-25}
                                max={25}
                                step={0.5}
                                value={shift}
                                onChange={(e) => setShift(Number(e.target.value))}
                            />
                        </label>
                        <button type="button" className={s.textLink} onClick={() => setShift(0)}>
                            {t("Επαναφορά σεναρίου", "Reset scenario")}
                        </button>
                    </>
                ) : null}
                <p className={s.note}>
                    {t(
                        "Το μοντέλο συνδυάζει για κάθε κλάδο τα αντίστοιχα περσινά ποσά και τον ρυθμό ανάπτυξης του εννεαμήνου με βάρη που προκύπτουν από τα σφάλματα προηγούμενων μηνών. Η εκτίμηση μπορεί να αλλάξει.",
                        "For each class the model blends last year’s monthly premiums with continued year-to-date growth, weighted by earlier monthly prediction errors. The result is a scenario and may change.",
                    )}
                </p>
                <a className={s.textLink} href="#market">
                    {t("Αλλαγή κλάδου", "Change business line")}
                </a>{" "}
                · {marketLink}
            </section>
            <section id="transactions" className={s.panel}>
                <p className={s.kicker}>{t("Εξαγορές και συμφωνίες", "Transactions")} · 27.11.2025</p>
                <h2>
                    {t(
                        "Η Πειραιώς ολοκλήρωσε την εξαγορά της Εθνικής Ασφαλιστικής",
                        "Piraeus completed the acquisition of Ethniki Insurance",
                    )}
                </h2>
                <p>
                    {t(
                        "Η τράπεζα ανακοίνωσε την απόκτηση του 100% της μητρικής εταιρείας της Εθνικής Ασφαλιστικής. Η ημερομηνία αφορά την ολοκλήρωση της συναλλαγής. Οι ετήσιες κατατάξεις διατηρούν τις οντότητες του εκδότη.",
                        "The bank reported acquiring 100% of Ethniki Holdings, the insurer’s parent. This date marks completion. Annual rankings retain the entities listed by the publisher.",
                    )}
                </p>
                <a className={s.textLink} href={deals}>
                    {t("Ανακοίνωση Πειραιώς", "Piraeus announcement")} <ArrowUpRight size={15} />
                </a>
            </section>
            {workspace && (
                <section id="analyst" className={s.panel + " " + s.tools}>
                    <p className={s.kicker}>Market Desk</p>
                    <h2>{t("Φωνητική ανάλυση και αναφορές", "Voice analyst and reports")}</h2>
                    <p>
                        {t(
                            "Η πρόσβαση απαιτεί ξεχωριστή σύνδεση. Οι σύνδεσμοι ανοίγουν τα εργαλεία δημόσιας έρευνας χωρίς να μεταφέρουν το χαρτοφυλάκιο ή τα ποσά σας.",
                            "Requires separate Market Desk access. These links open public-source research tools without sending your portfolio or entered figures.",
                        )}
                    </p>
                    <div className={s.actions}>
                        <a
                            className={s.textLink}
                            rel="noreferrer"
                            target="_blank"
                            href="https://report.policywallet.gr/?tab=overview#market-assistant"
                        >
                            {t("Ρωτήστε τον αναλυτή", "Ask the analyst")} ↗
                        </a>
                        <a
                            className={s.textLink}
                            rel="noreferrer"
                            target="_blank"
                            href="https://report.policywallet.gr/?tab=competition"
                        >
                            Excel / PowerPoint ↗
                        </a>
                        <a
                            className={s.textLink}
                            rel="noreferrer"
                            target="_blank"
                            href="https://report.policywallet.gr/?tab=research"
                        >
                            {t("Έρευνα κατά παραγγελία", "On-demand research")} ↗
                        </a>
                    </div>
                </section>
            )}
            <section id="sources" className={s.panel}>
                <h2>{t("Πηγές και όρια", "Sources and scope")}</h2>
                <p>
                    {t(
                        "Οι μηνιαίες συγκρίσεις αφορούν το ίδιο δείγμα 43 εταιρειών της ΕΑΕΕ. Η μεταβολή δείχνει ασφάλιστρα, όχι τιμές ασφαλιστηρίων ή ποιότητα κάλυψης.",
                        "Monthly figures use the matched EAEE survey of 43 insurers. Premium growth alone cannot establish changes in policy prices or coverage quality.",
                    )}
                </p>
                <div className={s.actions}>
                    <a href={edition.survey} className={s.textLink}>
                        {t("ΕΑΕΕ · Πίνακας 1", "EAEE · Table 1")} ↗
                    </a>
                    {marketLink}
                    <a href={ranks.url} className={s.textLink}>
                        Asfalistiki Agora · {table} ↗
                    </a>
                </div>
                {!workspace && (
                    <Link className="pw-primary-button" href="/market-desk#benchmark">
                        {t("Συγκρίνετε το χαρτοφυλάκιό σας", "Benchmark your portfolio")}
                    </Link>
                )}
            </section>
        </div>
    )
}
