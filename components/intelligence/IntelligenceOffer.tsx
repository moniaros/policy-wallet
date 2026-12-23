import Link from "next/link"
import { ArrowRight, CreditCard, CalendarCheck, UserRound } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import type { BillingView } from "@/lib/intelligence/billing"
import { MONTHLY_EUR_CENTS, monthlyAmount } from "@/lib/intelligence/plan"
import { CANCEL_CONSEQUENCE } from "@/lib/marketing/cancellation-statement"
import { authHref } from "@/lib/seo/locale-links"
import { beginSubscription, manageSubscription } from "@/app/(protected)/market-desk/actions"
import { IntelligenceFeatures } from "./IntelligenceFeatures"
import { SubscriptionValue } from "./SubscriptionValue"
import { BillingButton, RefreshPayment } from "./BillingControls"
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
                ? t("Επιστρέψατε χωρίς να ολοκληρώσετε την αγορά.", "You left checkout before completing your purchase.")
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
                "Ανάλυση αγοράς, συγκρίσεις εταιρειών και προβλέψεις ανά κλάδο.",
                "Market analysis, insurer comparisons and forecasts by line.",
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
                        "Σε ποιους κλάδους αναπτύσσεται το γραφείο σας ταχύτερα από την αγορά; Συγκρίνετε την παραγωγή σας ανά κλάδο, δείτε τη θέση κάθε ασφαλιστικής και εξετάστε σενάρια για τους επόμενους μήνες.",
                        "Where is your agency growing faster than the market? Compare written premiums by line, see where each insurer ranks and explore scenarios for the months ahead.",
                    )}
                </p>
                {(!locked || subscribing || paused) && (
                    <div className={s.rate} data-fact="intelligence.price">
                        <strong>{price}</strong>
                        <span>
                            {t("τον μήνα", "a month")}
                            <small>{t("Τελική τιμή ανά ασφαλιστή", "Final price per agent")}</small>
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
                <div className={s.actions}>
                    {!locked && (
                        <>
                            {salesOpen && (
                                <Link
                                    className="pw-primary-button"
                                    href={authHref("/auth/signup?role=agent&source=intelligence", language)}
                                >
                                    {t("Δημιουργία λογαριασμού ασφαλιστή", "Create an agent account")}{" "}
                                    <ArrowRight size={17} aria-hidden />
                                </Link>
                            )}
                            <Link
                                href={authHref("/auth/signin?as=agent&callbackUrl=%2Fmarket-desk", language)}
                                prefetch={false}
                                className={salesOpen ? s.textLink : "pw-primary-button"}
                            >
                                {salesOpen
                                    ? t("Έχω ήδη λογαριασμό", "I already have an account")
                                    : t("Είσοδος συνδρομητών", "Subscriber sign-in")}
                            </Link>
                        </>
                    )}
                    {subscribing && !checking && (
                        <form action={beginSubscription} className={s.purchase}>
                            <label>
                                <input name="businessCountry" type="checkbox" required value="GR" />
                                {t("Επιβεβαιώνω ότι η επαγγελματική μου έδρα και η διεύθυνση τιμολόγησης είναι στην Ελλάδα.",
                                    "I confirm my business and billing address are in Greece.")}
                            </label>
                            <BillingButton
                                primary
                                label={t("Συνέχεια για πληρωμή", "Continue to payment")}
                                busy={t("Μετάβαση…", "Opening…")}
                            />
                        </form>
                    )}
                    {locked && billing?.portal && <ManageBilling language={language} />}
                </div>
                <BillingNotice language={language} status={status} />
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
