"use client"

import { presentationCopy } from "@/lib/i18n/presentation"
import Link from "next/link"
import { ArrowRight, CheckCircle2 } from "lucide-react"
import { LoBPageShell } from "@/components/landing/LoBPageShell"
import { useLanguage } from "@/contexts/LanguageContext"
import { lossTestHref } from "@/components/loss-check/LossCheckBand"
import { agentRiskCopy } from "@/lib/i18n/agent-risk-tools"
import { localizeHref, authHref } from "@/lib/seo/locale-links"
import { AGENT_FAQS } from "./faqs"
import { productCategories } from "@/lib/product/catalog"
import { DEFAULT_PLAN_FACTS } from "@/lib/pricing/plan-defaults"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"

// The solo agent is the majority reader of this page — the pricing section
// must answer "how much for me?" without scrolling to the footer band.
// Name + price derive from the same defaults that seed the live catalog.
const AGENT_STARTER = DEFAULT_PLAN_FACTS.find((p) => p.id === "agent-starter")
import {
    ClientPortfolioDashboardWidget,
    GapAnalysisWidget,
    RenewalReminderWidget,
    BrandedReportWidget,
} from "@/components/landing/AgentWidgets"


export default function AgentSolutionsPage() {
    const { language } = useLanguage()
    const isGreek = language === "el"
    const risk = agentRiskCopy[isGreek ? "el" : "en"]
    const t = (el: string, en: string) => (isGreek ? el : en)

    return (
        <LoBPageShell activeNav="none" locale={language} audience="agent">
            <section className="px-6 pb-20 lg:px-12">
                <div className="mx-auto max-w-page">
                    <div className="mb-16 grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]"
                    >
                        <div>
                        <p className="mb-4 font-semibold text-primary dark:text-brand-accent">{presentationCopy[language].professionalTitle}</p>
                        <h1 className="mb-6 max-w-[920px] text-h1 font-semibold leading-[1.05] tracking-[-0.035em] text-[#0F172A] dark:text-white lg:text-[clamp(3rem,4.4vw,4.5rem)] text-balance">
                            {t("Ποιον πελάτη καλείτε για ανανέωση σήμερα;", "Know who to call before renewal.")}
                        </h1>
                        <p className="max-w-[760px] text-lead leading-relaxed text-[#475569] dark:text-slate-300">
                            {t(
                                "Βρείτε τις επόμενες λήξεις. Πριν από κάθε κλήση, ελέγξτε τα όρια και τις εξαιρέσεις.",
                                "See which client policies expire first. Review limits and exclusions before each call and flag questions for the insurer."
                            )}
                        </p>

                        <div className="mt-6 flex flex-wrap items-center gap-3">
                            <Link href={authHref("/auth/signup?role=agent", language)} className="pw-primary-button pw-btn-lg">
                                {t("Ξεκινήστε δωρεάν", "Start free")}
                                <ArrowRight aria-hidden className="h-4 w-4" />
                            </Link>
                            <Link
                                href={localizeHref("/pricing?audience=agent", language)}
                                className="pw-secondary-button pw-btn-lg"
                            >
                                {t("Δείτε τα πλάνα ασφαλιστών", "See agent plans")}
                            </Link>
                        </div>
                        <Link href={localizeHref("/intelligence", language)} className="mt-5 inline-flex items-center gap-2 font-semibold text-primary underline underline-offset-4">
                            Insurance Intelligence <ArrowRight aria-hidden size={16} />
                        </Link>
                        </div>
                        <div className="rounded-2xl bg-primary-soft p-3 sm:p-6">
                            <ClientPortfolioDashboardWidget isGreek={isGreek} />
                            <p className="mt-3 text-sm leading-relaxed text-foreground">{presentationCopy[language].professionalSample}</p>
                        </div>
                    </div>

                    {/* The three demonstrations below are h3s. Without this h2 the page
                        outline jumped h1 → h3, so a screen-reader user
                        navigating by heading could not tell what they belong to. */}
                    <h2 className="mb-8 text-h2 leading-[1.1] font-semibold tracking-[-0.03em] text-[#0F172A] dark:text-white text-balance">
                        {t("Πριν και μετά την επικοινωνία με τον πελάτη", "Before and after the renewal call")}
                    </h2>

                    <div className="grid gap-6 lg:grid-cols-3">
                        <article className="overflow-hidden rounded-[14px] border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
                            <div className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-4">
                                <GapAnalysisWidget isGreek={isGreek} />
                            <p className="mt-3 text-sm leading-relaxed text-foreground">{presentationCopy[language].professionalSample}</p>
                            </div>
                            <div className="p-6">
                                <h3 className="mb-2 text-h3 font-semibold leading-tight text-[#0F172A] dark:text-white">
                                    {t("Εντοπίστε σημεία για έλεγχο", "Spot terms worth checking")}
                                </h3>
                                <p className="text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                                    {presentationCopy[language === "en" ? "en" : "el"].agentReading}
                                </p>
                            </div>
                        </article>

                        <article className="overflow-hidden rounded-[14px] border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
                            <div className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-4">
                                <RenewalReminderWidget isGreek={isGreek} />
                            <p className="mt-3 text-sm leading-relaxed text-foreground">{presentationCopy[language].professionalSample}</p>
                            </div>
                            <div className="p-6">
                                <h3 className="mb-2 text-h3 font-semibold leading-tight text-[#0F172A] dark:text-white">
                                    {t("Έτοιμες υπενθυμίσεις", "Personalised renewal reminders")}
                                </h3>
                                <p className="text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                                    {t(
                                        // Sending reminders is the `renewalAutomation` entitlement
                                        // (sendBatchRenewalReminder, renewals/actions.ts): Agent Pro
                                        // and Agency. It said "from Agent Starter" until 2026-10-21
                                        // (PW-CONTENT-02, E36) — Starter has the expiring-policies
                                        // LIST, not the send.
                                        "Στείλτε στον πελάτη μια υπενθύμιση με το όνομά του, πριν λήξει το ασφαλιστήριό του — από το Agent Pro.",
                                        "Send your client a reminder with their name on it, before their policy expires — from Agent Pro."
                                    )}
                                </p>
                            </div>
                        </article>

                        <article className="overflow-hidden rounded-[14px] border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
                            <div className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-4">
                                <BrandedReportWidget isGreek={isGreek} />
                            <p className="mt-3 text-sm leading-relaxed text-foreground">{presentationCopy[language].professionalSample}</p>
                            </div>
                            <div className="p-6">
                                <h3 className="mb-2 text-h3 font-semibold leading-tight text-[#0F172A] dark:text-white">
                                    {t("Αναφορές με το δικό σας όνομα", "Branded client reports")}
                                </h3>
                                <p className="text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                                    {t(
                                        // Branded reports are Agent Pro and Agency (`brandedReport`; the route answers 403 below Pro).
                                        "Δώστε στον πελάτη μια καθαρή αναφορά με τα δικά σας στοιχεία, έτοιμη για εκτύπωση — από το Agent Pro.",
                                        "Hand your client a clear report carrying your own details, ready to print — from Agent Pro."
                                    )}
                                </p>
                            </div>
                        </article>
                    </div>
                </div>
            </section>

            <section aria-labelledby="agent-risk-tools" className="px-6 pb-20 lg:px-12 lg:pb-28">
                <div className="mx-auto max-w-page">
                    <h2 id="agent-risk-tools" className="max-w-[24ch] text-balance text-h2 font-semibold leading-[1.1] tracking-[-0.03em] text-foreground lg:text-h1">{risk.title}</h2>
                    <dl className="mt-8 grid gap-x-10 gap-y-7 md:grid-cols-3">
                        {risk.tools.map(([name, text]) => (
                            <div key={name} className="border-t border-border pt-5">
                                <dt className="text-title font-semibold text-foreground">{name}</dt>
                                <dd className="mt-2 text-body-lg leading-relaxed text-muted-foreground">{text}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-1 text-body-lg text-foreground">
                        {risk.plans}
                        <Link href={lossTestHref(language === "en" ? "en" : "el")} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4">{risk.open}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
                    </p>
                </div>
            </section>

            <section className="bg-[#F8FAFC] dark:bg-slate-900 px-6 py-20 lg:px-12 lg:py-28">
                <div className="mx-auto max-w-[1040px]">
                    <h2 className="mb-10 text-center text-h2 font-semibold tracking-[-0.03em] text-[#0F172A] dark:text-white lg:text-h1">
                        {t("Από το ασφαλιστήριο στην αναφορά, σε τρία βήματα.", "From policy to report, in three steps.")}
                    </h2>

                    <div className="grid gap-4 md:grid-cols-3">
                        <div className="rounded-2xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                            <p className="mb-3 text-caption font-semibold uppercase tracking-[0.15em] text-[#29685B] dark:text-brand-accent">01</p>
                            <h3 className="mb-2 text-title font-semibold text-[#0F172A] dark:text-white">
                                {t("Στέλνετε το ασφαλιστήριο", "Upload client policies")}
                            </h3>
                            <p className="text-body text-[#475569] dark:text-slate-300">
                                {t("Έως 10 αρχεία με μία κίνηση. Το πελατολόγιό σας το ανεβάζετε χωριστά — έως 100 πελάτες στο Agent Starter.", "Up to 10 files in a single step. Your client list imports separately — up to 100 clients on Agent Starter.")}
                            </p>
                        </div>

                        <div className="rounded-2xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                            <p className="mb-3 text-caption font-semibold uppercase tracking-[0.15em] text-[#29685B] dark:text-brand-accent">02</p>
                            <h3 className="mb-2 text-title font-semibold text-[#0F172A] dark:text-white">
                                {t("Το διαβάζουμε", "Review the terms")}
                            </h3>
                            <p className="text-body text-[#475569] dark:text-slate-300">
                                {t("Βλέπετε τα αποτελέσματα των διαθέσιμων ελέγχων και τα στοιχεία στα οποία βασίστηκαν.", "See the results of available checks and the information behind them.")}
                            </p>
                        </div>

                        <div className="rounded-2xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                            <p className="mb-3 text-caption font-semibold uppercase tracking-[0.15em] text-[#29685B] dark:text-brand-accent">03</p>
                            <h3 className="mb-2 text-title font-semibold text-[#0F172A] dark:text-white">
                                {t("Δίνετε την αναφορά", "Share your findings")}
                            </h3>
                            <p className="text-body text-[#475569] dark:text-slate-300">
                                {t("Καθαρή αναφορά με το όνομά σας, έτοιμη να τη δώσετε στον πελάτη (από το Agent Pro).", "A clear report with your name on it, ready to hand to your client (from Agent Pro).")}
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            <section className="px-6 py-20 lg:px-12 lg:py-28">
                <div className="mx-auto grid max-w-[1040px] gap-6 lg:grid-cols-[1.35fr_1fr]">
                    <div className="rounded-2xl border border-[#DCEBDA] dark:border-[#29685B]/40 bg-[#F0FDF4] dark:bg-[#29685B]/15 p-8">
                        <h3 className="mb-3 text-h2 font-semibold leading-tight text-[#0F172A] dark:text-white">
                            {t("Για ασφαλιστικά γραφεία με ομάδα", "For agencies with a team")}
                        </h3>
                        <p className="mb-3 text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                            {t(
                                "Το Agency προσφέρει πρόσβαση ανά ρόλο, λίστα ανανεώσεων και αναφορές με τα στοιχεία του γραφείου σας.",
                                "With Agency, each team member has access based on their role. Track upcoming renewals and prepare reports with your agency’s details."
                            )}
                        </p>
                        {AGENT_STARTER ? (
                            <p className="mb-6 text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                                {t(
                                    `Δουλεύετε μόνοι σας; Ξεκινάτε δωρεάν, και το ${AGENT_STARTER.displayName} κοστίζει ${formatPlanPrice(AGENT_STARTER.monthlyEur, "el")}/μήνα.`,
                                    `Working on your own? You start free, and ${AGENT_STARTER.displayName} is ${formatPlanPrice(AGENT_STARTER.monthlyEur, "en")}/month.`
                                )}
                            </p>
                        ) : null}
                        <Link href={localizeHref("/pricing?audience=agent", language)} className="inline-flex min-h-11 items-center gap-1.5 text-body font-semibold text-[#0F172A] hover:underline dark:text-white">
                            {t("Δείτε τα πλάνα ασφαλιστών", "See agent plans")} <ArrowRight aria-hidden className="h-4 w-4" />
                        </Link>
                    </div>

                    {/* Verifiable-fact tile — no invented testimonials (EU consumer-law risk). */}
                    <div className="rounded-2xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
                        <p className="mb-5 text-lg font-semibold text-[#29685B] dark:text-brand-accent">
                            {t("Τι παίρνετε από την πρώτη μέρα", "What you get from day one")}
                        </p>
                        <ul className="space-y-4">
                            {[
                                t("Τα βασικά στοιχεία κάθε ασφαλιστηρίου συγκεντρωμένα", "Key details from each policy in one place"),
                                t(
                                    `${productCategories.length} ασφαλιστικοί κλάδοι, κάθε ελληνική ασφαλιστική`,
                                    `${productCategories.length} lines of insurance, every Greek insurer`,
                                ),
                                // Verifiable: the extraction pipeline classifies these
                                // specialty schedules into the advisor's book — measured
                                // against real Greek policy wordings, not aspirational.
                                t(
                                    "Και ειδικά είδη ασφάλισης: μεταφορές, σκάφη, πληρώματα, χρήματα και ζημιές από παράνομες πράξεις υπαλλήλων",
                                    "Specialty lines too: cargo, marine hull, ships' crews, money, fidelity",
                                ),
                                t("Δεδομένα πελατών σε διακομιστές στην ΕΕ, κρυπτογραφημένα", "Client data on servers in the EU, encrypted"),
                            ].map((fact) => (
                                <li key={fact} className="flex items-start gap-3 text-body-lg leading-relaxed text-[#0F172A] dark:text-white">
                                    <CheckCircle2 className="mt-1 h-4 w-4 flex-shrink-0 text-[#29685B] dark:text-brand-accent" />
                                    {fact}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>

                <div className="mx-auto mt-12 max-w-[1040px] rounded-2xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
                    <h3 className="mb-4 text-h2 font-semibold leading-tight tracking-[-0.03em] text-[#0F172A] dark:text-white">
                        {t("Δοκιμάστε το με έναν πελάτη.", "Try it with one client.")}
                    </h3>
                    <Link href={authHref("/auth/signup?role=agent", language)} className="pw-primary-button pw-btn-lg">
                        {t("Ανοίξτε δωρεάν λογαριασμό", "Open a free account")}
                        <ArrowRight aria-hidden className="h-4 w-4" />
                    </Link>
                </div>
            </section>

            <section className="px-6 pb-20 lg:px-12">
                <div className="mx-auto max-w-[1040px] rounded-2xl bg-primary-soft p-6 sm:p-10">
                    <p className="mb-3 text-sm font-semibold">{presentationCopy[language].homeSample}</p>
                    <h2 className="max-w-[32ch] text-h2 font-semibold leading-tight">
                        {t("«Αν πλημμυρίσει το σπίτι μου, καλύπτομαι;»", "“Am I covered if my home floods?”")}
                    </h2>
                    <div className="mt-6 grid gap-6 md:grid-cols-2">
                        <div>
                            <h3 className="mb-2 font-semibold">{t("Τι γράφει το έγγραφο", "What the document says")}</h3>
                            <p>{t("Η κάλυψη για ζημιές από νερό αναφέρει διαρροή σωλήνα. Στη συγκεκριμένη σελίδα δεν αναφέρεται πλημμύρα.", "The water damage clause mentions leaking pipes. This page says nothing about flooding.")}</p>
                        </div>
                        <div>
                            <h3 className="mb-2 font-semibold">{t("Τι να ρωτήσετε την εταιρεία", "What to ask the insurer")}</h3>
                            <p>{t("«Μπορείτε να μου στείλετε τον πίνακα καλύψεων και να επιβεβαιώσετε αν περιλαμβάνεται η πλημμύρα, με ποιο όριο και ποια απαλλαγή;»", "“Could you send the cover schedule and confirm whether it includes flooding? If so, what limit and deductible apply?”")}</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Answers to the questions an agent (and an answer engine) actually
                asks — including the CRM negative this page most needs. */}
            <section aria-labelledby="agents-faq-heading" className="px-6 pb-24 lg:px-12">
                <div className="mx-auto max-w-[820px]">
                    <h2
                        id="agents-faq-heading"
                        className="mb-8 text-h2 font-semibold leading-[1.1] tracking-[-0.03em] text-[#0F172A] dark:text-white"
                    >
                        {t("Ερωτήσεις για το γραφείο σας", "Questions from agents and brokers")}
                    </h2>
                    <div className="space-y-8">
                        {AGENT_FAQS.map((item) => (
                            <div key={item.q.en}>
                                <h3 className="mb-2 text-title font-semibold text-[#0F172A] dark:text-white">
                                    {t(item.q.el, item.q.en)}
                                </h3>
                                <p className="text-body-lg leading-relaxed text-[#475569] dark:text-slate-300">
                                    {t(item.a.el, item.a.en)}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </LoBPageShell>
    )
}
