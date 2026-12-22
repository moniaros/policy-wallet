import Link from "next/link"
import { ArrowRight, ArrowUpRight, Building2, FileBarChart, UserRound } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import { quoteHref } from "@/lib/intelligence/quotes"
import s from "./market.module.css"

export function IntelligenceOffer({ language, locked = false }: { language: Locale; locked?: boolean }) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const offers = [
        {
            interest: "intelligence-agency",
            icon: Building2,
            title: t("Γραφείο ή δίκτυο", "Agency or network"),
            copy: t("Άδειες για τα μέλη της ομάδας σας", "Named licences for your team"),
        },
        {
            interest: "intelligence-solo",
            icon: UserRound,
            title: t("Ατομική άδεια", "Individual licence"),
            copy: t("Πρόσβαση για έναν ασφαλιστή ή μεσίτη", "Access for one agent or broker"),
        },
        {
            interest: "intelligence-report",
            icon: FileBarChart,
            title: t("Ειδική αναφορά", "Custom report"),
            copy: t(
                "Ξεχωριστή ανάθεση για κλάδους και εταιρείες της επιλογής σας",
                "A separate brief on the lines and insurers you choose",
            ),
        },
    ] as const
    return (
        <div className={s.intro}>
            <div>
                <p className={s.kicker}>
                    {locked
                        ? t("Απαιτείται ενεργή άδεια", "Active licence required")
                        : t("Για ασφαλιστές και μεσίτες", "For agents and brokers")}
                </p>
                <h1>Insurance Intelligence</h1>
                <p className={s.lead}>
                    {locked
                        ? t(
                              "Ο λογαριασμός σας δεν έχει ενεργή άδεια. Ζητήστε προσφορά για εσάς ή την ομάδα σας για να δείτε την ανάλυση της αγοράς και να συγκρίνετε την παραγωγή σας ανά κλάδο.",
                              "Your account has no active licence. Request a quote for yourself or your team to access the market analysis and compare your written premiums by line.",
                          )
                        : t(
                              "Σε ποιους κλάδους αναπτύσσεται το γραφείο σας ταχύτερα από την αγορά; Συγκρίνετε τα ασφάλιστρά σας για την ίδια περίοδο και δείτε τι σημαίνει η διαφορά σε ευρώ.",
                              "Where is your agency growing faster than the Greek market? Compare written premiums by line for the same period and see what the difference means in euros.",
                          )}
                </p>
                <div className={s.actions}>
                    <Link href={quoteHref(language, "intelligence-agency")} className="pw-primary-button">
                        {t("Ζητήστε προσφορά για το γραφείο σας", "Get an agency quote")}{" "}
                        <ArrowRight size={17} aria-hidden />
                    </Link>
                    {!locked && (
                        <Link
                            href={language === "en" ? "/market-desk?lang=en" : "/market-desk"}
                            prefetch={false}
                            className={s.textLink}
                        >
                            {t("Είσοδος συνδρομητών", "Subscriber sign-in")}
                        </Link>
                    )}
                </div>
                <p className={s.access}>
                    {t(
                        "Η ανάλυση διατίθεται μόνο με ξεχωριστή συνδρομή. Η πρόσβαση ενεργοποιείται μετά την εξόφληση.",
                        "Analysis requires a separate paid subscription. Access starts after payment is confirmed.",
                    )}
                </p>
            </div>
            <section className={s.forest}>
                <p className={s.eyebrow}>{t("Τιμή κατόπιν προσφοράς", "Priced on request")}</p>
                <h2>{t("Τι χρειάζεστε;", "What do you need?")}</h2>
                {offers.map(({ interest, icon: Icon, title, copy }) => (
                    <Link className={s.offer} key={interest} href={quoteHref(language, interest)}>
                        <Icon size={22} aria-hidden />
                        <span>
                            <strong>{title}</strong>
                            <span>{copy}</span>
                        </span>
                        <ArrowUpRight size={19} aria-hidden />
                    </Link>
                ))}
            </section>
        </div>
    )
}
