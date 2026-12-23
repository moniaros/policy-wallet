import { ChartNoAxesCombined, BriefcaseBusiness, ListOrdered } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { IntelligenceOffer } from "./IntelligenceOffer"
import s from "./market.module.css"

export function IntelligenceLanding({ language, salesOpen = false }: { language: Locale; salesOpen?: boolean }) {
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
            title: t("Το χαρτοφυλάκιό σας", "Your agency’s portfolio"),
            copy: t(
                "Εντοπίστε σε ποιες εταιρείες συγκεντρώνεται η παραγωγή σας και πόσα ασφαλιστήρια λήγουν τις επόμενες 30 ημέρες. Κάθε μέλος βλέπει μόνο όσα του επιτρέπεται να διαχειρίζεται.",
                "Check which insurers account for most of your premiums and how many policies expire in the next 30 days. Each team member sees only the policies they can access.",
            ),
        },
    ]
    return (
        <>
            <PublicHeader locale={language} audience="agent" />
            <main id={SKIP_LINK_TARGET_ID} tabIndex={-1} className={s.public}>
                <div className={s.wrap}>
                    <IntelligenceOffer language={language} salesOpen={salesOpen} />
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
                </div>
            </main>
            <PublicMegaFooter locale={language} audience="agent" />
        </>
    )
}
