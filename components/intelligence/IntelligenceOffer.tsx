import Link from "next/link"
import { ArrowRight, CreditCard, CalendarCheck, UserRound } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import type { BillingView } from "@/lib/intelligence/billing"
import { MONTHLY_EUR_CENTS, monthlyAmount } from "@/lib/intelligence/plan"
import { CANCEL_CONSEQUENCE } from "@/lib/marketing/cancellation-statement"
import { manageSubscription } from "@/app/(protected)/market-desk/actions"
import { IntelligenceFeatures } from "./IntelligenceFeatures"
import { SubscriptionValue } from "./SubscriptionValue"
import { BillingButton, RefreshPayment, PurchaseForm, OfferActions } from "./BillingControls"
import s from "./market.module.css"

export function ManageBilling({ language }: { language: Locale }) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    return (
        <form action={manageSubscription}>
            <BillingButton label={t("Διαχείριση συνδρομής", "Manage subscription")} busy={t("Μετάβαση…", "Opening…")} />
        </form>
    )
}

export function BillingNotice({ language, status }: { language: Locale; status?: string }) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const message =
        status === "territory"
            ? t("Η συνδρομή διατίθεται μόνο για επαγγελματική χρήση με έδρα στην Ελλάδα.", "Subscriptions are available only to professionals based in Greece.")
            : status === "limit"
            ? t("Περιμένετε ένα λεπτό και δοκιμάστε ξανά.", "Please wait a minute and try again.")
            : status === "error"
              ? t(
                    "Δεν άνοιξε η σελίδα χρέωσης. Δοκιμάστε ξανά σε λίγο.",
                    "Billing could not be opened. Please try again shortly.",
                )
              : status === "cancel"
                ? t("Η αγορά δεν ολοκληρώθηκε. Επιβεβαιώστε την έδρα σας για να συνεχίσετε την πληρωμή.", "Your purchase is unfinished. Confirm your business location to resume payment.")
                : null
    return message ? (
        <p role="status" className={s.access}>
            {message}
        </p>
    ) : null
}

type Props = { language: Locale; locked?: boolean; salesOpen?: boolean; billing?: BillingView; status?: string }

export function IntelligenceOffer({ language, locked = false, salesOpen = false, billing, status }: Props) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const price = monthlyAmount(language)
    const subscribing = locked && billing?.amount === MONTHLY_EUR_CENTS && !billing.unavailable && status !== "disabled"
    const checking = locked && (billing?.pending || (status === "return" && subscribing))
    const paused = locked
        ? !billing || billing.unavailable || status === "disabled" || (!!billing.amount && !subscribing)
        : !salesOpen
    const details = [
        {
            icon: UserRound,
            title: t("Ένας επαγγελματικός λογαριασμός", "One professional account"),
            copy: t(
                "Επιλέξτε κλάδο και συγκρίνετε δύο ασφαλιστικές στην ίδια περίοδο. Δείτε τις πηγές και ξεχωρίστε τα δημοσιευμένα στοιχεία από τις προβλέψεις.",
                "Choose a business line and compare two insurers over the same period. Check the sources and see published figures separately from forecasts.",
            ),
        },
        {
            icon: CreditCard,
            title: t("Πληρωμή μέσω", "Payment via") + " Stripe",
            copy: t(
                "Βλέπετε το τελικό ποσό πριν πληρώσετε. Η πρόσβαση ενεργοποιείται αυτόματα μετά την εξόφληση.",
                "Review the total before paying. Your access starts automatically once payment is confirmed.",
            ),
        },
        {
            icon: CalendarCheck,
            title: t("Μηνιαία ανανέωση", "Monthly renewal"),
            copy: t(
                "Αλλάξτε κάρτα, κατεβάστε παραστατικά ή ακυρώστε την επόμενη ανανέωση από τον λογαριασμό σας.",
                "Update your card, download invoices or cancel your next renewal from your account.",
            ),
        },
    ]
    return (
        <>
        <div className={s.intro} id="subscription">
            <div>
                <p className={s.kicker}>
                    {locked
                        ? t("Απαιτείται ενεργή συνδρομή", "Active subscription required")
                        : t("Για ασφαλιστές και μεσίτες στην Ελλάδα", "For agents and brokers in Greece")}
                </p>
                <h1>Insurance Intelligence</h1>
                <p className={s.lead}>
                    {t(
                        "Πού κερδίζει έδαφος το γραφείο σας; Συγκρίνετε την παραγωγή σας με την αγορά και δείτε ποιες ασφαλιστικές κερδίζουν μερίδιο ανά κλάδο. Ξεκινήστε χωρίς εισαγωγή πελατών.",
                        "Where is your agency outpacing the market? Compare premium growth and see which insurers are gaining share in each line. Start without uploading client records.",
                    )}
                </p>
                {(!locked || subscribing || paused) && (
                    <div className={s.rate} data-fact="intelligence.price">
                        <strong>{price}</strong>
                        <span>
                            {t("τον μήνα", "a month")}
                            <small>{t("Με ΦΠΑ · Ανά ασφαλιστή", "VAT included · Per agent")}</small>
                        </span>
                    </div>
                )}
                {(paused || (locked && !subscribing) || checking) && (
                    <div className={s.plan} role="status">
                        {paused
                            ? t(
                                  "Οι νέες συνδρομές δεν είναι διαθέσιμες αυτή τη στιγμή.",
                                  "New subscriptions are currently unavailable.",
                              )
                            : checking
                              ? t(
                                    "Ελέγχουμε την πληρωμή σας. Η σελίδα θα ενημερωθεί αυτόματα. Δεν χρειάζεται δεύτερη αγορά.",
                                    "Checking your payment. This page will refresh automatically. No need to purchase again.",
                                )
                              : t(
                                    "Η πρόσβαση δεν είναι ενεργή. Ελέγξτε την τελευταία πληρωμή και την κάρτα σας στη διαχείριση συνδρομής.",
                                    "Access is inactive. Review your latest invoice and payment method under Manage subscription.",
                                )}
                    </div>
                )}
                <BillingNotice language={language} status={status} />
                <div className={s.actions}>
                    {!locked && <OfferActions language={language} salesOpen={salesOpen} placement="top" />}
                    {subscribing && !checking && <PurchaseForm language={language} resume={status === "cancel"} />}
                    {locked && billing?.portal && <ManageBilling language={language} />}
                </div>
                {checking && <RefreshPayment label={t("Νέος έλεγχος πληρωμής", "Check payment again")} />}
                {(!locked || subscribing) && (
                    <p className={s.access}>
                        {t(
                            "Η συνδρομή ανανεώνεται αυτόματα κάθε μήνα. Αν ακυρώσετε,",
                            "Your subscription renews automatically every month. If you cancel,",
                        )}{" "}{CANCEL_CONSEQUENCE[language]}.
                    </p>
                )}
            </div>
            <section className={s.forest}>
                <p className={s.eyebrow}>{t("Ατομική συνδρομή", "Individual subscription")}</p>
                <h2>{t("Πώς λειτουργεί η συνδρομή", "How the subscription works")}</h2>
                {details.map(({ icon: Icon, title, copy }) => (
                    <div className={s.offer} key={title}>
                        <Icon size={22} aria-hidden />
                        <span>
                            <strong>{title}</strong>
                            <span>{copy}</span>
                        </span>
                    </div>
                ))}
            </section>
        </div>
        {(!locked || (subscribing && !checking)) && <SubscriptionValue language={language} />}
        {/* Without a seat this page said a price and nothing about what it buys. */}
        {locked && <IntelligenceFeatures language={language} />}
        {locked && paused && (
            <p className={s.access} style={{ marginTop: 24 }}>
                {t(
                    "Τα στοιχεία του δικού σας χαρτοφυλακίου παραμένουν διαθέσιμα στις ενότητες",
                    "Figures from your own book stay available under",
                )}{" "}
                <Link className={s.textLink} href="/renewals" prefetch={false}>{t("Ανανεώσεις", "Renewals")}</Link>{" "}
                {t("και", "and")}{" "}
                <Link className={s.textLink} href="/insights" prefetch={false}>{t("Αναλυτικά στοιχεία", "Insights")}</Link>.
            </p>
        )}
        </>
    )
}
