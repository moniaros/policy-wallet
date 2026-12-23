import type { Locale } from "@/lib/intelligence/market"
import { PublicHeader } from "@/components/public/PublicHeader"
import { PublicMegaFooter } from "@/components/landing/PublicMegaFooter"
import { SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { IntelligenceFeatures } from "./IntelligenceFeatures"
import { IntelligenceOffer } from "./IntelligenceOffer"
import s from "./market.module.css"

export function IntelligenceLanding({ language, salesOpen = false }: { language: Locale; salesOpen?: boolean }) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    return (
        <>
            <PublicHeader locale={language} audience="agent" />
            <main id={SKIP_LINK_TARGET_ID} tabIndex={-1} className={s.public}>
                <div className={s.wrap}>
                    <IntelligenceOffer language={language} salesOpen={salesOpen} />
                    <IntelligenceFeatures language={language} />
                    <div className={s.actions} style={{ marginTop: 24 }}>
                        <a className="pw-secondary-button" href="#subscription">
                            {t("Τιμή και πρόσβαση", "Price and access")}
                        </a>
                        <p>{t("Μπορείτε να συγκρίνετε κλάδους και ασφαλιστικές χωρίς εισαγωγή πελατών. Ο σχεδιασμός ανανεώσεων απαιτεί καταχωρισμένα ασφαλιστήρια.",
                            "Compare lines and insurers without importing clients. Renewal planning requires policies in your workspace.")}</p>
                    </div>
                </div>
            </main>
            <PublicMegaFooter locale={language} audience="agent" />
        </>
    )
}
