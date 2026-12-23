import { ChartNoAxesCombined, BriefcaseBusiness, ListOrdered } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import s from "./market.module.css"

/** What the report holds: on the public page, and in the app for an agent without a seat. */
export function IntelligenceFeatures({ language }: { language: Locale }) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const features = [
        {
            icon: ChartNoAxesCombined,
            title: t("Παραγωγή ανά κλάδο", "Premiums by line"),
            copy: t(
                "Δείτε πώς μεταβάλλονται τα ασφάλιστρα κάθε μήνα και από την αρχή του έτους. Εξετάστε διαφορετικά σενάρια για τους μήνες που απομένουν.",
                "Track monthly and year-to-date changes in written premiums. Test different scenarios for the remaining months of the year.",
            ),
        },
        {
            icon: ListOrdered,
            title: t("Θέση των ασφαλιστικών", "Insurer rankings"),
            copy: t(
                "Επιλέξτε τις εταιρείες που σας ενδιαφέρουν. Συγκρίνετε παραγωγή, ανάπτυξη και μερίδια όπου υπάρχουν δημοσιευμένα στοιχεία και ελέγξτε την πηγή κάθε πίνακα.",
                "Select the insurers you follow. Compare premiums, growth and market share where published and check the source for each table.",
            ),
        },
        {
            icon: BriefcaseBusiness,
            title: t("Προετοιμασία ανανεώσεων", "Plan upcoming renewals"),
            copy: t(
                "Δείτε την αξία των επόμενων ανανεώσεων ανά ασφαλιστική. Υπολογίστε τη διαφορά αν αλλάξει το ποσοστό διατήρησης και ανοίξτε τις ανανεώσεις της ίδιας περιόδου.",
                "See which insurers account for the most premium due for renewal in your book. Model a change in retention and open the tracked renewals for the same period.",
            ),
        },
    ]
    return (
            <section
                className={s.audiences}
                aria-label={t("Τι περιλαμβάνει η συνδρομή", "Subscription features")}
            >
                {features.map(({ icon: Icon, title, copy }) => (
                    <article className={s.panel} key={title}>
                        <Icon aria-hidden size={24} />
                        <h2>{title}</h2>
                        <p>{copy}</p>
                    </article>
                ))}
            </section>
    )
}
