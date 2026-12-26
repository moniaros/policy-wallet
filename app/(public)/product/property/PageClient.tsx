import React from "react"
import { authHref } from "@/lib/seo/locale-links"
import Link from "next/link"
import { Shield, CheckCircle2 } from "lucide-react"
import { ProductCategoryExplorer } from "@/components/landing/ProductCategoryExplorer"
import { LobFaq } from "@/components/landing/LobFaq"
import { LoBPageShell } from "@/components/landing/LoBPageShell"
import { MARKET_NUMBERS } from "@/lib/marketing/market-numbers"
import { localizeHref } from "@/lib/seo/locale-links"
import { PRIMARY_ACTION, pick, CTA_REASSURANCE } from "@/lib/marketing/positioning"

export default function PropertyProductPage({ locale }: { locale: "el" | "en" }) {
    const isGreek = locale === "el"
    const t = (el: string, en: string) => (isGreek ? el : en)

    return (
        <LoBPageShell activeNav="product" locale={locale} lossEvent="earthquake">

            {/* HERO */}
            <section className="px-6 lg:px-12">
                <div className="mx-auto max-w-form text-center">
                    <h1 className="text-h1 lg:text-display [overflow-wrap:anywhere] leading-[1.05] tracking-[-0.04em] font-semibold text-[#0F172A] dark:text-white mb-8 text-balance">
                        {t("Ασφάλεια σπιτιού: τι προβλέπει η δική σας;", "Home insurance: what does yours provide?")}
                    </h1>
                    <p className="mx-auto max-w-reading text-title leading-[1.5] text-[#475569] dark:text-slate-300 mb-10">
                        {t("Δείτε για ποιο ποσό είναι ασφαλισμένο το σπίτι και αν αναφέρονται σεισμός, πυρκαγιά και πλημμύρα. Η μείωση ΕΝΦΙΑ έχει και άλλες προϋποθέσεις.", "See the insured amount and whether earthquake, fire and flood are listed. ENFIA relief also has other conditions.")}
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <Link href={authHref("/auth/signup", locale)} className="pw-primary-button pw-btn-lg w-full sm:w-auto">
                            {pick(PRIMARY_ACTION, locale)}
                        </Link>
                    </div>
                    <p className="mt-3 text-body-sm text-[#5B6A7A] dark:text-slate-400">
                        {pick(CTA_REASSURANCE, locale)}
                    </p>
                </div>
            </section>

            {/* FEATURE DEEP DIVE */}
            <section className="px-6 lg:px-12 py-24 mt-12 bg-[#F8FAFC] dark:bg-slate-900">
                <div className="mx-auto max-w-page grid md:grid-cols-2 gap-16 items-center">
                    {/* Mock UI — left on desktop */}
                    <div className="order-last md:order-first bg-white dark:bg-slate-900 p-8 rounded-xl border border-[#E2E8F0] dark:border-slate-800 shadow-[0_20px_40px_rgba(0,0,0,0.04)]">
                        <div className="flex items-center justify-between mb-8 border-b border-gray-100 dark:border-white/10 pb-4">
                            <div>
                                <p className="text-body font-bold text-[#0F172A] dark:text-white uppercase tracking-wider">{t("Κύρια κατοικία", "Primary residence")}</p>
                                <p className="text-body-sm text-gray-500 dark:text-gray-400">{t("120 τ.μ. — Αθήνα", "120 sq.m — Athens")}</p>
                            </div>
                        </div>
                        <div className="space-y-6">
                            <div>
                                <div className="flex justify-between text-sm mb-2">
                                    <span className="text-[#475569] dark:text-slate-300">{t("Κόστος ανακατασκευής", "Cost to rebuild")}</span>
                                    <span className="font-medium text-amber-700 dark:text-amber-300">{t("Υπασφαλισμένο κατά 15%", "Underinsured by 15%")}</span>
                                </div>
                                <div className="w-full bg-gray-100 dark:bg-white/10 h-2 rounded-full">
                                    <div className="bg-amber-500 w-[85%] h-2 rounded-full" />
                                </div>
                            </div>
                            <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-100 dark:border-amber-800/40 flex justify-between items-center">
                                <div>
                                    <p className="font-bold text-amber-900 dark:text-amber-200 text-sm">{t("Έκπτωση ΕΝΦΙΑ", "ENFIA discount")}</p>
                                    <p className="text-xs text-amber-700 dark:text-amber-200 mt-1">{t("Η πλημμύρα δεν αναφέρεται στο δείγμα", "Flood is not listed in the sample")}</p>
                                </div>
                                <Shield className="w-6 h-6 text-amber-500" />
                            </div>
                        </div>
                    </div>

                    <div>
                        <h2 className="text-h2 font-semibold tracking-[-0.03em] mb-6 leading-[1.1] text-[#0F172A] dark:text-white text-balance">
                            {t("Βρείτε τις βασικές καλύψεις της κατοικίας σας.", "Find the main cover in your home policy.")}
                        </h2>
                        <p className="text-[#475569] dark:text-slate-300 text-lead leading-relaxed mb-8">
                            {t("Σας βοηθάμε να βρείτε τα ποσά, τις εξαιρέσεις και τις υποχρεώσεις που αναφέρει το ασφαλιστήριο. Για την επάρκεια της κάλυψης χρειάζεται συζήτηση με τον ασφαλιστή σας.", "We help you find the amounts, exclusions and obligations stated in the policy. Discuss whether the cover is adequate with your adviser.")}
                        </p>
                        <ul className="space-y-6">
                            <li className="flex gap-4">
                                <div className="flex-shrink-0 mt-1"><CheckCircle2 className="w-6 h-6 text-[#29685B] dark:text-brand-accent" /></div>
                                <div>
                                    <h3 className="text-lead font-semibold text-[#0F172A] dark:text-white">{t("Έλεγχος κόστους ανακατασκευής", "Rebuild cost check")}</h3>
                                    <p className="text-[#475569] dark:text-slate-300">{t("Με το Family, συγκρίνουμε σχετικά ποσά όταν αναφέρονται στο ίδιο το έγγραφο. Δεν εκτιμούμε ανεξάρτητα πόσο κοστίζει να ξαναχτιστεί το σπίτι σας.", "With Family, we compare relevant amounts when the document itself states them. We do not independently estimate the cost of rebuilding your home.")}</p>
                                </div>
                            </li>
                            <li className="flex gap-4">
                                <div className="flex-shrink-0 mt-1"><CheckCircle2 className="w-6 h-6 text-[#29685B] dark:text-brand-accent" /></div>
                                <div>
                                    <h3 className="text-lead font-semibold text-[#0F172A] dark:text-white">{t("Έκπτωση ΕΝΦΙΑ (Ελλάδα)", "ENFIA tax discount (GR)")}</h3>
                                    <p className="text-[#475569] dark:text-slate-300">{t("Εντοπίστε αν αναφέρονται σεισμός, πυρκαγιά και πλημμύρα. Η ΑΑΔΕ ελέγχει αν δικαιούστε μείωση ΕΝΦΙΑ, μαζί με τη διάρκεια και το ποσό ασφάλισης.", "Find whether earthquake, fire and flood are listed. AADE checks eligibility for ENFIA relief, including the insurance period and amount.")}</p>
                                </div>
                            </li>
                            <li className="flex gap-4">
                                <div className="flex-shrink-0 mt-1"><CheckCircle2 className="w-6 h-6 text-[#29685B] dark:text-brand-accent" /></div>
                                <div>
                                    <h3 className="text-lead font-semibold text-[#0F172A] dark:text-white">{t("Μένετε με ενοίκιο;", "Renting your home?")}</h3>
                                    <p className="text-[#475569] dark:text-slate-300">{t("Η ασφάλεια κατοικίας δεν αφορά μόνο ιδιοκτήτες. Διαβάζουμε με τον ίδιο τρόπο το περιεχόμενο και την ευθύνη του ενοικιαστή. Έτσι ξέρετε τι σας προστατεύει και στο σπίτι που νοικιάζετε.", "Home insurance is not only for owners. We read contents and tenant liability the same way. So you know what protects you in the home you rent, too.")}</p>
                                </div>
                            </li>
                        </ul>
                    </div>
                </div>
            </section>

            {/* ENFIA QUALIFICATION + EVIDENCE (§6) — the statutory facts from
                the same sourced entry the homepage renders (ν.5162/2024
                άρθρο 10), then the checklist of what to keep. The page
                explains qualification; it never promises the discount — the
                assessment is ΑΑΔΕ's, not ours. */}
            <section className="px-6 lg:px-12 py-24">
                <div className="mx-auto max-w-reading">
                    <h2 className="text-h2 font-semibold tracking-[-0.03em] leading-[1.1] text-[#0F172A] dark:text-white text-balance mb-6">
                        {t("Η έκπτωση ΕΝΦΙΑ, με αριθμούς", "The ENFIA discount, in numbers")}
                    </h2>
                    {(() => {
                        const enfia = MARKET_NUMBERS.find((n) => n.id === "enfia-2025")
                        if (!enfia) return null
                        return (
                            <>
                                <ul className="space-y-4 text-lead leading-relaxed text-[#475569] dark:text-slate-300">
                                    <li>{t("Για τον ΕΝΦΙΑ 2027: μείωση 20% για κατοικία φορολογητέας αξίας έως 500.000 € και 10% πάνω από αυτό το ποσό, εφόσον πληρούνται οι όροι της ΑΑΔΕ και υπήρχε πλήρης ετήσια ασφάλιση το 2026.", "For ENFIA 2027: 20% relief for a home with a taxable value up to €500,000 and 10% above that, subject to AADE's conditions and a full year of qualifying insurance in 2026.")}</li>
                                    <li>{t("Χρειάζονται μαζί οι καλύψεις σεισμού, πυρκαγιάς και πλημμύρας. Μπορούν να προκύπτουν από περισσότερα ασφαλιστήρια, εφόσον πληρούνται οι προϋποθέσεις της ΑΑΔΕ.", "Earthquake, fire and flood cover must apply together. They may be provided by more than one policy, subject to AADE's conditions.")}</li>
                                    <li>{t("Το ποσό ασφάλισης πρέπει να καλύπτει την αξία ανακατασκευής του κτιρίου. Ελέγξτε την ελάχιστη αξία ανά τετραγωνικό στις οδηγίες της ΑΑΔΕ για το έτος της αίτησής σας.", "The insured amount must cover the building’s rebuild value. Check AADE’s minimum value per square metre for your application year.")}</li>
                                    <li>{t("Απαιτούνται τουλάχιστον τρεις μήνες ασφάλισης μέσα στο προηγούμενο έτος. Για μικρότερη διάρκεια από ένα έτος, η μείωση είναι αναλογική.", "At least three months of insurance in the preceding year are required. For less than a full year, relief is proportional.")}</li>
                                </ul>
                                <p className="mt-6 text-body-sm text-[#5B6A7A] dark:text-slate-400">
                                    {t("Πηγή: ", "Source: ")}
                                    <a href={enfia.source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                                        {pick(enfia.source.name, locale)}
                                    </a>
                                </p>
                            </>
                        )
                    })()}

                    <h3 className="mt-12 mb-4 text-title font-semibold text-[#0F172A] dark:text-white">
                        {t("Τι να έχετε πρόχειρο", "What to keep at hand")}
                    </h3>
                    <ul className="space-y-3 text-lead leading-relaxed text-[#475569] dark:text-slate-300 list-disc pl-6">
                        <li>{t("Τον πίνακα καλύψεων με τους τρεις κινδύνους ονομαστικά.", "The schedule of covers naming all three perils.")}</li>
                        <li>{t("Το ασφαλιζόμενο κεφάλαιο και τα τετραγωνικά του κτίσματος.", "The sum insured and the building's square metres.")}</li>
                        <li>{t("Τις ημερομηνίες έναρξης και λήξης της κάλυψης.", "The cover's start and end dates.")}</li>
                    </ul>
                    <p className="mt-8 text-body text-[#5B6A7A] dark:text-slate-400">
                        {t("Όλη η διαδικασία, βήμα προς βήμα: ", "The whole process, step by step: ")}
                        <Link href={localizeHref("/guides/ekptosi-enfia-asfalisi-katoikias", locale)} className="font-semibold text-[#29685B] dark:text-brand-accent underline underline-offset-4">
                            {t("ο οδηγός για την έκπτωση ΕΝΦΙΑ.", "the ENFIA discount guide.")}
                        </Link>
                    </p>
                </div>
            </section>

            <LobFaq categoryId="property" locale={locale} />

            <ProductCategoryExplorer currentCategoryId="property" locale={locale} />

            {/* CTA */}
            <section className="bg-cta-dark text-white py-24 text-center px-6">
                <h2 className="text-h2 lg:text-h1 font-semibold tracking-[-0.03em] leading-[1.1] mb-8 text-white max-w-2xl mx-auto text-balance">
                    {t("Δείτε τι γράφει η ασφάλεια της κατοικίας σας.", "See what your home policy says.")}
                </h2>
                <Link href={authHref("/auth/signup", locale)} className="pw-primary-button-mint pw-btn-lg">
                    {t("Ανεβάστε το ασφαλιστήριο κατοικίας", "Upload your home policy")}
                </Link>
            </section>

        </LoBPageShell>
    )
}
