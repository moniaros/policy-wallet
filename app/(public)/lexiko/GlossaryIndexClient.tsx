"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { LoBPageShell } from "@/components/landing/LoBPageShell"
import { useLanguage } from "@/contexts/LanguageContext"
import type { glossaryIndexEntries } from "@/lib/glossary/content"
import { localizeHref } from "@/lib/seo/locale-links"

function searchKey(value: string) {
    return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ς", "σ").trim()
}

export default function GlossaryIndexClient({ entries }: { entries: ReturnType<typeof glossaryIndexEntries> }) {
    const [query, setQuery] = useState("")
    const input = useRef<HTMLInputElement>(null)
    const { language } = useLanguage()
    const isGreek = language === "el"
    const t = (el: string, en: string) => (isGreek ? el : en)
    const words = searchKey(query).split(/\s+/).filter(Boolean)
    const matches = (text: string) => words.every((word) => text.includes(word))
    const namedMatches = entries.filter((entry) => matches(searchKey(entry.names.join(" "))))
    const results = words.length === 0 ? entries : [
        ...namedMatches,
        ...entries.filter((entry) => !namedMatches.includes(entry) &&
            matches(searchKey([...entry.names, entry.description].join(" ")))),
    ]

    function clearSearch() {
        setQuery("")
        input.current?.focus()
    }

    return (
        <LoBPageShell activeNav="none" locale={language}>
            <section className="mx-auto max-w-[860px] px-6 pb-16 text-center md:px-12">
                <h1 className="mb-6 text-h1 font-semibold leading-[1.05] tracking-[-0.03em] text-[#0F172A] md:text-display dark:text-white">
                    {t(
                        "Οι ασφαλιστικοί όροι σε απλά ελληνικά",
                        "Insurance terms in plain language"
                    )}
                </h1>
                <p className="mx-auto max-w-[620px] text-lead leading-relaxed text-[#475569] dark:text-slate-400">
                    {t(
                        "Τι σημαίνει «απαλλαγή»; Τι είναι το «ασφαλισμένο κεφάλαιο»; Εξηγούμε τους όρους με απλά λόγια και σας δείχνουμε πού να τους βρείτε στο ασφαλιστήριό σας.",
                        "Deductible, exclusion, sum insured: short, clear explanations of the terms that decide what you pay and what you receive — with a guide to finding each one in your own policy."
                    )}
                </p>
            </section>

            <section className="mx-auto max-w-[1040px] px-6 pb-24 md:px-12">
                <div role="search" className="mb-8 max-w-2xl">
                    <label htmlFor="term-search" className="mb-2 block font-semibold text-foreground">
                        {t("Αναζήτηση όρου", "Find a term")}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                        <input ref={input} id="term-search" type="search" value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={t("π.χ. δήλωση ζημιάς", "e.g. reporting a loss")}
                            className="min-h-12 w-full flex-1 rounded-lg border border-border bg-background px-4 text-base text-foreground focus-visible:outline-2 focus-visible:outline-primary" />
                        {query && <button type="button" onClick={clearSearch} className="min-h-11 px-2 font-medium text-primary underline underline-offset-4">
                            {t("Όλοι οι όροι", "Show all terms")}
                        </button>}
                    </div>
                </div>
                <p role="status" className="mb-4 text-body text-muted-foreground">
                    {results.length ? <>{t("Αποτελέσματα", "Results")} ({results.length})</> :
                        t("Δεν βρέθηκε όρος. Δοκιμάστε άλλη λέξη ή επιλέξτε «Όλοι οι όροι».", "No terms found. Try another word or clear the search.")}
                </p>
                <div className="grid gap-5 sm:grid-cols-2">
                    {results.map((entry) => (
                        <Link
                            key={entry.slug}
                            href={localizeHref(`/lexiko/${entry.slug}`, language)}
                            className="group rounded-2xl border border-border bg-background p-6 focus-visible:outline-2 focus-visible:outline-primary hover:border-primary"
                        >
                            <h2 className="mb-2 text-title font-semibold leading-snug tracking-tight text-[#0F172A] transition-colors duration-150 group-hover:text-[#29685B] dark:text-white dark:group-hover:text-[#A7F3D0]">
                                {entry.title}
                            </h2>
                            <p className="mb-4 line-clamp-3 text-body leading-relaxed text-[#475569] dark:text-slate-300">
                                {entry.description}
                            </p>
                            <span className="inline-flex items-center gap-1.5 text-body font-semibold text-[#29685B] transition-all duration-150 group-hover:gap-2.5 dark:text-brand-accent">
                                {t("Διαβάστε τον ορισμό", "Read the definition")}
                                <ArrowRight className="h-4 w-4" />
                            </span>
                        </Link>
                    ))}
                </div>
            </section>
        </LoBPageShell>
    )
}
