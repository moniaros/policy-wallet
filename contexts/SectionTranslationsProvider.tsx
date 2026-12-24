"use client"

import React, { useContext } from "react"
import type { getTranslations } from "@/lib/i18n"
import type { Language } from "@/lib/i18n/types"
import { LanguageStateContext, TranslationsContext } from "@/contexts/LanguageContext"

type Dictionary = ReturnType<typeof getTranslations>

/**
 * `t` for a subtree that reads only a few sections of the dictionary.
 *
 * TranslationsProvider ships the whole app's copy in both languages (594 KB,
 * 164 KB compressed). Sign-up and sign-in read three sections of it, so a
 * server layout picks those and passes them here. Reading any other section
 * below this provider is undefined at runtime, which the cast hides from the
 * compiler: tests/unit/auth-dictionary-sections.test.ts walks the imports and
 * fails on one.
 */
export function SectionTranslationsProvider({ sections, children }: {
    sections: Record<Language, Partial<Dictionary>>
    children: React.ReactNode
}) {
    const state = useContext(LanguageStateContext)
    if (!state) throw new Error("SectionTranslationsProvider must be rendered inside a LanguageProvider")
    return (
        <TranslationsContext.Provider value={sections[state.language] as Dictionary}>
            {children}
        </TranslationsContext.Provider>
    )
}
