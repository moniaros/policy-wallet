import Link from "next/link"
import { ArrowUpRight, ArrowRight, ChartNoAxesCombined, BriefcaseBusiness, Building2 } from "lucide-react"
import { edition, measures, marketFormat, type Locale } from "@/lib/intelligence/market"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { MarketChart } from "./MarketChart"
import s from "./market.module.css"

export function IntelligenceLanding({ language }: { language: Locale }) {
    const { t, amount, pct, period } = marketFormat(language)
    const root = t("", "/en")
    const insights = root + "/market-insights"
    const latest = measures("total")
    const audiences = [
        {
            icon: ChartNoAxesCombined,
            label: t("Για όλους", "For everyone"),
            title: "PolicyWallet Insights",
            copy: t(
                "Δείτε πώς μεταβλήθηκαν τα ασφάλιστρα στην Ελλάδα και ποιες εταιρείες είχαν τη μεγαλύτερη παραγωγή ανά κλάδο.",
                "Explore changes in Greek insurance premiums and see the leading insurers by business line.",
            ),
            url: insights,
            action: t("Δείτε την έρευνα", "Explore the research"),
        },
        {
            icon: BriefcaseBusiness,
            label: t("Για διαμεσολαβητές", "For intermediaries"),
            title: t("Το χαρτοφυλάκιό σας", "Your portfolio"),
            copy: t(
                "Συγκρίνετε τον ρυθμό ανάπτυξής σας με την αγορά για τους ίδιους μήνες και δείτε πόση παραγωγή αντιστοιχεί στη διαφορά.",
                "Compare your growth with the market over matching months and calculate the premium needed to close the gap.",
            ),
            url: "/market-desk#benchmark",
            action: t("Σύγκριση με σύνδεση", "Sign in to benchmark"),
        },
        {
            icon: Building2,
            label: t("Για επιχειρήσεις", "For organisations"),
            title: t("Στρατηγική και έρευνα", "Strategy and research"),
            copy: t(
                "Συγκρίνετε ασφαλιστικές, δοκιμάστε ένα σενάριο για το τέλος του έτους και εξαγάγετε στοιχεία με τις πηγές τους.",
                "Compare insurers, test a year-end scenario and export the underlying figures with their sources.",
            ),
            url: insights + "#rankings",
            action: t("Συγκρίνετε εταιρείες", "Compare insurers"),
        },
    ]
    return (
        <>
            <PublicHeader locale={language} />
            <main id={SKIP_LINK_TARGET_ID} tabIndex={-1} className={s.public}>
                <div className={s.wrap}>
                    <div className={s.intro}>
                        <div>
                            <p className={s.kicker}>PolicyWallet Intelligence</p>
                            <h1>{t("Η ελληνική ασφαλιστική αγορά σε αριθμούς", "Greek insurance in numbers")}</h1>
                            <p className={s.lead}>
                                {t(
                                    "Τι αλλάζει στην παραγωγή ασφαλίστρων; Εξετάστε κάθε κλάδο, συγκρίνετε εταιρείες και ελέγξτε την πηγή πίσω από κάθε αριθμό.",
                                    "Which lines are driving premium growth? Explore the figures, compare insurers and check the sources behind each number.",
                                )}
                            </p>
                            <div className={s.actions}>
                                <Link href={insights} className="pw-primary-button">
                                    {t("Ανάλυση αγοράς", "Explore market data")} <ArrowRight size={17} />
                                </Link>
                                <Link href="/market-desk" className="pw-secondary-button">
                                    {t("Άνοιγμα στην εφαρμογή", "Open in the app")}
                                </Link>
                            </div>
                        </div>
                        <div className={s.forest}>
                            <p className={s.eyebrow}>
                                {period(edition.through)} · {t("Δείγμα ΕΑΕΕ", "EAEE survey")}
                            </p>
                            <strong className={s.big}>{amount(latest.actual)}</strong>
                            <p>
                                {pct(latest.growth)}{" "}
                                {t("σε σχέση με το εννεάμηνο του 2025", "vs the same nine months in 2025")}
                            </p>
                            <MarketChart language={language} line="total" months={edition.through} />
                            <a className={s.textLink} href={edition.survey}>
                                {t("ΕΑΕΕ, πίνακας 1", "EAEE, table 1")} <ArrowUpRight size={16} />
                            </a>
                        </div>
                    </div>
                    <div className={s.audiences}>
                        {audiences.map((a) => (
                            <section key={a.url} className={s.panel}>
                                <a.icon size={26} aria-hidden />
                                <p className={s.kicker}>{a.label}</p>
                                <h2>{a.title}</h2>
                                <p>{a.copy}</p>
                                <Link href={a.url} className={s.textLink}>
                                    {a.action}
                                    <ArrowRight size={16} />
                                </Link>
                            </section>
                        ))}
                    </div>
                    <section className={s.bands}>
                        <div>
                            <p className={s.kicker}>{t("Εκθέσεις και δείκτες", "Research and indicators")}</p>
                            <h2>{t("Επιλέξτε θέμα", "Browse by topic")}</h2>
                        </div>
                        <div>
                            {[
                                ["market", t("Μηνιαία παραγωγή ανά κλάδο", "Monthly premiums by class")],
                                [
                                    "observatories",
                                    t("Αυτοκίνητο, υγεία, ζωή και περιουσία", "Motor, health, life and property"),
                                ],
                                ["rankings", t("Ετήσια κατάταξη ασφαλιστικών", "Annual insurer rankings")],
                                ["outlook", t("Εκτίμηση έτους και σενάρια", "Full-year outlook and scenarios")],
                                ["transactions", t("Εξαγορές και συμφωνίες", "Acquisitions and transactions")],
                            ].map(([id, label]) => (
                                <Link className={s.topic} href={insights + "#" + id} key={id}>
                                    {label}
                                    <ArrowRight size={18} />
                                </Link>
                            ))}
                        </div>
                    </section>
                    <section className={s.banner}>
                        <div>
                            <h2>{t("Για ομάδες στρατηγικής", "For strategy teams")}</h2>
                            <p>
                                {t(
                                    "Συζητήστε μαζί μας τις ανάγκες σας για εταιρικές αναφορές, πρόσβαση μέσω API ή παρουσιάσεις με τη δική σας επωνυμία. Η έρευνα βασίζεται σε δημόσια στοιχεία. Τα δεδομένα πελατών παραμένουν ιδιωτικά.",
                                    "Talk to us about team reporting, API access or presentations with your branding. Our research uses public sources. Client portfolios stay private.",
                                )}
                            </p>
                        </div>
                        <Link href={root + "/contact"} className="pw-secondary-button">
                            {t("Επικοινωνία", "Contact us")}
                            <ArrowRight size={16} />
                        </Link>
                    </section>
                </div>
            </main>
            <PublicMegaFooter locale={language} />
        </>
    )
}
