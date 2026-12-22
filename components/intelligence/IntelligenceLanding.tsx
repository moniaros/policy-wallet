import Link from "next/link"
import { ArrowUpRight, ArrowRight, ChartNoAxesCombined, BriefcaseBusiness, CalendarClock } from "lucide-react"
import { edition, measures, marketFormat, type Locale } from "@/lib/intelligence/market"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { authHref, localizeHref } from "@/lib/seo/locale-links"
import { MarketChart } from "./MarketChart"
import s from "./market.module.css"

export function IntelligenceLanding({ language }: { language: Locale }) {
    const { t, amount, pct, period } = marketFormat(language)
    const desk = language === "en" ? "/market-desk?lang=en" : "/market-desk"
    const latest = measures("total")
    const features = [
        {
            icon: ChartNoAxesCombined,
            title: t("Ποιοι κλάδοι αναπτύσσονται;", "Which lines are growing?"),
            copy: t(
                "Δείτε πώς μεταβλήθηκαν τα ασφάλιστρα σε κάθε κλάδο, σε ευρώ και σε ποσοστό. Ξεχωρίστε την αύξηση ενός μήνα από την πορεία της χρονιάς.",
                "See how premiums changed in euros and as a percentage. Compare individual months with the year-to-date trend for each line.",
            ),
            section: "market",
            action: t("Ανάλυση ανά κλάδο", "Explore business lines"),
        },
        {
            icon: BriefcaseBusiness,
            title: t("Πού βρίσκεται το γραφείο σας;", "How does your agency compare?"),
            copy: t(
                "Συγκρίνετε τα εγγεγραμμένα ασφάλιστρα του γραφείου σας με την αγορά για τον ίδιο κλάδο και τους ίδιους μήνες. Δείτε πόσα ευρώ αντιστοιχούν στη διαφορά των ρυθμών ανάπτυξης.",
                "Compare your written premiums with the market for the same line and months. See what the difference in growth rates means for your agency in euros.",
            ),
            section: "compare-book",
            action: t("Σύγκριση με την αγορά", "Compare with the market"),
        },
        {
            icon: CalendarClock,
            title: t("Ποιες ανανεώσεις πλησιάζουν;", "Which renewals are coming up?"),
            copy: t(
                "Δείτε πόσα ασφαλιστήρια λήγουν τις επόμενες 30 ημέρες και ποια εταιρεία συγκεντρώνει το μεγαλύτερο μέρος των ασφαλίστρων του χαρτοφυλακίου σας.",
                "Check how many policies expire in the next 30 days and which insurer accounts for the largest share of your recorded premiums.",
            ),
            section: "benchmark",
            action: t("Έλεγχος ανανεώσεων", "Review renewals"),
        },
    ]
    return (
        <>
            <PublicHeader locale={language} audience="agent" />
            <main id={SKIP_LINK_TARGET_ID} tabIndex={-1} className={s.public}>
                <div className={s.wrap}>
                    <div className={s.intro}>
                        <div>
                            <p className={s.kicker}>{t("Για ασφαλιστές και μεσίτες", "For agents and brokers")}</p>
                            <h1>Insurance Intelligence</h1>
                            <p className={s.lead}>
                                {t(
                                    "Πώς κινείται η παραγωγή σας σε σχέση με την ελληνική ασφαλιστική αγορά; Συγκρίνετε την πορεία του γραφείου σας ανά κλάδο, δείτε τα μερίδια των ασφαλιστικών εταιρειών και οργανώστε τις επόμενες ανανεώσεις.",
                                    "How does your agency’s growth compare with the Greek insurance market? Track written premiums by business line, compare insurers’ market shares and plan upcoming renewals.",
                                )}
                            </p>
                            <div className={s.actions}>
                                <Link href={desk} prefetch={false} className="pw-primary-button">
                                    {t("Άνοιγμα ανάλυσης", "Open analysis")} <ArrowRight size={17} />
                                </Link>
                                <Link
                                    href={authHref("/auth/signup?role=agent", language)}
                                    className="pw-secondary-button"
                                >
                                    {t("Εγγραφή ασφαλιστή", "Create an agent account")}
                                </Link>
                            </div>
                            <p className={s.access}>
                                {t(
                                    "Η πλήρης ανάλυση είναι διαθέσιμη μόνο με λογαριασμό ασφαλιστή.",
                                    "Full access requires an agent account.",
                                )}
                            </p>
                        </div>
                        <div className={s.forest}>
                            <p className={s.eyebrow}>
                                {t("Παραγωγή ασφαλίστρων", "Written premiums")} · {period(edition.through)}
                            </p>
                            <strong className={s.big}>{amount(latest.actual)}</strong>
                            <p>
                                {pct(latest.growth)}{" "}
                                {t("σε σχέση με τους ίδιους μήνες του 2025", "compared with the same months in 2025")}
                            </p>
                            <MarketChart language={language} line="total" months={edition.through} />
                            <a className={s.textLink} href={edition.survey}>
                                {t("Έρευνα ΕΑΕΕ · 43 ασφαλιστικές εταιρείες", "EAEE survey · 43 insurers")}{" "}
                                <ArrowUpRight size={16} />
                            </a>
                        </div>
                    </div>
                    <div className={s.audiences}>
                        {features.map((feature) => (
                            <section key={feature.title} className={s.panel}>
                                <feature.icon size={26} aria-hidden />
                                <h2>{feature.title}</h2>
                                <p>{feature.copy}</p>
                                <Link href={desk + "#" + feature.section} prefetch={false} className={s.textLink}>
                                    {feature.action}
                                    <ArrowRight size={16} />
                                </Link>
                            </section>
                        ))}
                    </div>
                    <section className={s.bands}>
                        <div>
                            <p className={s.kicker}>{t("Στοιχεία και πηγές", "Data and sources")}</p>
                            <h2>{t("Η αγορά ανά κλάδο και εταιρεία", "The market by business line and insurer")}</h2>
                            <p className={s.explanation}>
                                {t(
                                    "Οι μηνιαίες συγκρίσεις βασίζονται στα στοιχεία της ΕΑΕΕ. Η ετήσια κατάταξη προέρχεται από την Ασφαλιστική Αγορά. Κάθε πίνακας αναφέρει την περίοδο και την πηγή του.",
                                    "Monthly comparisons use EAEE data. Annual rankings come from Asfalistiki Agora. Each table identifies its reporting period and source.",
                                )}
                            </p>
                        </div>
                        <div>
                            {[
                                [
                                    "observatories",
                                    t("Αυτοκίνητο, υγεία, ζωή και περιουσία", "Motor, health, life and property"),
                                ],
                                [
                                    "rankings",
                                    t(
                                        "Κατάταξη και μερίδια ασφαλιστικών εταιρειών",
                                        "Insurer rankings and market shares",
                                    ),
                                ],
                                ["outlook", t("Σενάρια παραγωγής για το τέλος του έτους", "Year-end premium scenarios")],
                                ["transactions", t("Εξαγορές και συμφωνίες", "Acquisitions and transactions")],
                                ["sources", t("Πηγές και τρόπος υπολογισμού", "Sources and methodology")],
                            ].map(([id, label]) => (
                                <Link className={s.topic} href={desk + "#" + id} prefetch={false} key={id}>
                                    {label}
                                    <ArrowRight size={18} />
                                </Link>
                            ))}
                        </div>
                    </section>
                    <section className={s.banner}>
                        <div>
                            <h2>{t("Για ασφαλιστικά γραφεία και δίκτυα", "For agencies and broker networks")}</h2>
                            <p>
                                {t(
                                    "Χρειάζεστε αναφορά για συγκεκριμένους κλάδους ή εταιρείες; Πείτε μας ποιες συγκρίσεις χρησιμοποιείτε στις συναντήσεις της ομάδας σας.",
                                    "Need a report for specific lines or insurers? Tell us which comparisons you use in your team meetings.",
                                )}
                            </p>
                        </div>
                        <Link href={localizeHref("/contact", language)} className="pw-secondary-button">
                            {t("Επικοινωνία", "Contact us")}
                            <ArrowRight size={16} />
                        </Link>
                    </section>
                </div>
            </main>
            <PublicMegaFooter locale={language} audience="agent" />
        </>
    )
}
