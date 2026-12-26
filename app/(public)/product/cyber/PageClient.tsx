import React from "react"
import { authHref } from "@/lib/seo/locale-links"
import Link from "next/link"
import { Shield, CheckCircle2 } from "lucide-react"
import { ProductCategoryExplorer } from "@/components/landing/ProductCategoryExplorer"
import { LobFaq } from "@/components/landing/LobFaq"
import { LoBPageShell } from "@/components/landing/LoBPageShell"
import { PRIMARY_ACTION, pick, CTA_REASSURANCE } from "@/lib/marketing/positioning"

export default function CyberProductPage({ locale }: { locale: "el" | "en" }) {
    const isGreek = locale === "el"
    const t = (el: string, en: string) => (isGreek ? el : en)

    return (
        <LoBPageShell activeNav="product" locale={locale} lossEvent="cyber">

            {/* HERO */}
            <section className="px-6 lg:px-12">
                <div className="mx-auto max-w-form text-center">
                    <h1 className="text-h1 lg:text-display [overflow-wrap:anywhere] leading-[1.05] tracking-[-0.04em] font-semibold text-[#0F172A] dark:text-white mb-8 text-balance">
                        {t("Κυβερνοεπίθεση: τι καλύπτει η ασφάλειά σας;", "Ransomware, downtime, liability: what covers you?")}
                    </h1>
                    <p className="mx-auto max-w-reading text-title leading-[1.5] text-[#475569] dark:text-slate-300 mb-10">
                        {t("Δείτε τι αναφέρει το ασφαλιστήριο για κλοπή δεδομένων, κλείδωμα αρχείων και διακοπή της δουλειάς. Ελέγξτε τα ποσά, τις εξαιρέσεις και τους χρόνους αναμονής.", "See what the policy says about data theft, locked files and business interruption. Check amounts, exclusions and waiting periods.")}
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
                    <div>
                        <h2 className="text-h2 font-semibold tracking-[-0.03em] mb-6 leading-[1.1] text-[#0F172A] dark:text-white text-balance">
                            {t("Αν γίνει κυβερνοεπίθεση, ξέρετε τι καλύπτεται;", "If an attack hits, do you already know what applies?")}
                        </h2>
                        <p className="text-[#475569] dark:text-slate-300 text-lead leading-relaxed mb-8">
                            {t("Κρατήστε πρόχειρα τα στοιχεία επικοινωνίας που αναφέρει το ασφαλιστήριο για βοήθεια σε κυβερνοεπίθεση.", "Keep the policy's contact details for cyber incident support at hand.")}
                        </p>
                        <ul className="space-y-6">
                            <li className="flex gap-4">
                                <div className="flex-shrink-0 mt-1"><CheckCircle2 className="w-6 h-6 text-[#29685B] dark:text-brand-accent" /></div>
                                <div>
                                    <h3 className="text-lead font-semibold text-[#0F172A] dark:text-white">{t("Κάλυψη για ψηφιακό εκβιασμό", "Ransomware cover")}</h3>
                                    <p className="text-[#475569] dark:text-slate-300">{t("Δείτε αν αναφέρεται κάλυψη για ψηφιακό εκβιασμό και ποιους όρους έχει. Η αναφορά ποσού δεν εγγυάται ότι μια πληρωμή λύτρων επιτρέπεται ή αποζημιώνεται.", "Check whether cyber extortion cover is listed and on what terms. A stated limit does not guarantee that a ransom payment is permitted or reimbursed.")}</p>
                                </div>
                            </li>
                            <li className="flex gap-4">
                                <div className="flex-shrink-0 mt-1"><CheckCircle2 className="w-6 h-6 text-[#29685B] dark:text-brand-accent" /></div>
                                <div>
                                    <h3 className="text-lead font-semibold text-[#0F172A] dark:text-white">{t("Απώλεια κερδών", "Loss of profits")}</h3>
                                    <p className="text-[#475569] dark:text-slate-300">{t("Δείτε τα χρονικά όρια αποζημίωσης σε περίπτωση που η επιχείρηση σταματήσει να λειτουργεί λόγω κυβερνοεπίθεσης.", "See the time limits on compensation if the business stops operating because of a cyber attack.")}</p>
                                </div>
                            </li>
                        </ul>
                    </div>

                    {/* Mock UI */}
                    <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-[#E2E8F0] dark:border-slate-800 shadow-[0_20px_40px_rgba(0,0,0,0.04)]">
                        <div className="flex items-center justify-between mb-8 border-b border-gray-100 dark:border-white/10 pb-4">
                            <div>
                                <p className="text-body font-bold text-[#0F172A] dark:text-white uppercase tracking-wider">{t("Κυβερνοασφάλεια επιχείρησης", "Business cyber cover")}</p>
                                <p className="text-body-sm text-[#166534] dark:text-brand-accent font-medium mt-1">{t("Ενεργό", "Active")}</p>
                            </div>
                            <div className="text-right">
                                <div className="text-title font-medium text-[#0F172A] dark:text-white">{t("2,5 εκατ. €", "€2.5M")}</div>
                                <p className="text-body-sm text-gray-500 dark:text-gray-400">{t("Συνολικό όριο", "Total limit")}</p>
                            </div>
                        </div>
                        <div className="space-y-6">
                            <div className="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg flex justify-between items-center border border-purple-100 dark:border-purple-800/40">
                                <div className="font-medium text-purple-900 dark:text-purple-200 text-sm">{t("Όριο εκβιασμού: 500.000 €", "Extortion limit: €500k")}</div>
                            </div>
                            <div className="p-4 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 rounded-lg text-sm border border-slate-200 dark:border-white/10">
                                <p className="font-bold flex items-center gap-2 mb-2"><Shield className="w-4 h-4" /> {t("Ομάδα άμεσης επέμβασης: εξωτερικός συνεργάτης", "Response team: external partner")}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">{t("Χρόνος αναμονής: 12 ώρες", "Waiting period: 12 hours")}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <LobFaq categoryId="cyber" locale={locale} />

            <ProductCategoryExplorer currentCategoryId="cyber" locale={locale} />

            {/* CTA */}
            <section className="bg-cta-dark text-white py-24 text-center px-6">
                <h2 className="text-h2 lg:text-h1 font-semibold tracking-[-0.03em] leading-[1.1] mb-8 text-white max-w-2xl mx-auto text-balance">
                    {t("Μάθετε τι ισχύει πριν συμβεί.", "Find out what applies before it happens.")}
                </h2>
                <Link href={authHref("/auth/signup", locale)} className="pw-primary-button-mint pw-btn-lg">
                    {t("Ανεβάστε το ασφαλιστήριο κυβερνοασφάλειας", "Upload your cyber policy")}
                </Link>
            </section>

        </LoBPageShell>
    )
}
