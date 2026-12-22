import Link from "next/link"
import { ArrowRight, CreditCard, CalendarCheck, UserRound } from "lucide-react"
import type { Locale } from "@/lib/intelligence/market"
import type { BillingView } from "@/lib/intelligence/billing"
import { authHref } from "@/lib/seo/locale-links"
import { beginSubscription, manageSubscription } from "@/app/(protected)/market-desk/actions"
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
        status === "limit"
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

type Props = { language: Locale; locked?: boolean; billing?: BillingView; status?: string }

export function IntelligenceOffer({ language, locked = false, billing, status }: Props) {
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const price = billing?.amount
        ? new Intl.NumberFormat(t("el-GR", "en-IE"), {
              style: "currency",
              currency: "EUR",
              minimumFractionDigits: 2,
          }).format(billing.amount / 100)
        : null
    const details = [
        {
            icon: UserRound,
            title: t("Ατομική συνδρομή", "Individual subscription"),
            copy: t(
                "Για έναν ασφαλιστή ή μεσίτη με προσωπικό λογαριασμό.",
                "For one agent or broker using their own account.",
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
                "Αλλάξτε κάρτα, κατεβάστε παραστατικά ή ακυρώστε τη συνδρομή σας. Η πρόσβαση ισχύει μέχρι το τέλος της πληρωμένης περιόδου.",
                "Update your card, download invoices or cancel online. Access lasts through the paid period.",
            ),
        },
    ]
    return (
        <div className={s.intro}>
            <div>
                <p className={s.kicker}>
                    {locked
                        ? t("Απαιτείται ενεργή συνδρομή", "Active subscription required")
                        : t("Για ασφαλιστές και μεσίτες", "For agents and brokers")}
                </p>
                <h1>Insurance Intelligence</h1>
                <p className={s.lead}>
                    {t(
                        "Σε ποιους κλάδους αναπτύσσεται το γραφείο σας ταχύτερα από την αγορά; Συγκρίνετε την παραγωγή σας ανά κλάδο, δείτε τη θέση κάθε ασφαλιστικής και εξετάστε σενάρια για τους επόμενους μήνες.",
                        "Where is your agency growing faster than the market? Compare written premiums by line, see where each insurer ranks and explore scenarios for the months ahead.",
                    )}
                </p>
                {locked && (
                    <div className={s.plan} role="status">
                        {billing?.unavailable || !billing || status === "disabled" ? (
                            t(
                                "Οι νέες συνδρομές δεν είναι διαθέσιμες αυτή τη στιγμή.",
                                "New subscriptions are currently unavailable.",
                            )
                        ) : billing.pending ? (
                            t(
                                "Η πληρωμή εκκρεμεί. Ελέγξτε την κατάσταση της συνδρομής σας πριν δοκιμάσετε ξανά.",
                                "Payment is pending. Check your subscription before trying again.",
                            )
                        ) : price ? (
                            <>
                                <strong>{price}</strong>{" "}
                                {t("τον μήνα με αυτόματη ανανέωση", "per month, automatically renewed")}
                            </>
                        ) : (
                            t(
                                "Η πρόσβαση δεν είναι ενεργή. Ελέγξτε την πληρωμή σας στη διαχείριση συνδρομής.",
                                "Access is inactive. Check your payment under Manage subscription.",
                            )
                        )}
                    </div>
                )}
                <div className={s.actions}>
                    {!locked && (
                        <>
                            <Link
                                className="pw-primary-button"
                                href={authHref("/auth/signup?role=agent&source=intelligence", language)}
                            >
                                {t("Δημιουργία λογαριασμού ασφαλιστή", "Create an agent account")}{" "}
                                <ArrowRight size={17} aria-hidden />
                            </Link>
                            <Link
                                href={authHref("/auth/signin?callbackUrl=%2Fmarket-desk", language)}
                                prefetch={false}
                                className={s.textLink}
                            >
                                {t("Έχω ήδη λογαριασμό", "I already have an account")}
                            </Link>
                        </>
                    )}
                    {locked && price && status !== "disabled" && (
                        <form action={beginSubscription}>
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
                {locked && (billing?.pending || status === "return") && <RefreshPayment />}
                {!locked && (
                    <p className={s.access}>
                        {t(
                            "Η ανάλυση απαιτεί ξεχωριστή συνδρομή. Συνδεθείτε για να δείτε τη μηνιαία τιμή.",
                            "Analysis requires a separate subscription. Sign in to see the monthly price.",
                        )}
                    </p>
                )}
            </div>
            <section className={s.forest}>
                <p className={s.eyebrow}>Insurance Intelligence</p>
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
    )
}
