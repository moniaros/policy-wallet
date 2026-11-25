/**
 * Who gets an analysis in English (platform-costs-2026-11-25, B6).
 *
 * The analysis prose is written in Greek. Its English side starts as a
 * PLACEHOLDER holding the same Greek text (greek-to-bilingual.ts), and a batch
 * translation pass used to replace it on every deep run — in a product whose
 * default language is Greek. The pass now runs only when the policy's owner
 * reads English; otherwise the run is marked `deferred` and the placeholder
 * stays. Every English reader falls back to that placeholder (the gap cards,
 * the API, the recommendation generator, the report), so nothing renders
 * empty; the analysis card and the report tell an English reader the
 * analysis is shown in Greek.
 *
 * Client-safe: the analysis card imports it.
 */
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

export type EnglishTranslation = "eager" | "deferred"

/** Translate a run's prose eagerly only for an owner whose stored language is English. */
export function englishTranslationFor(ownerPreferredLanguage: string | null | undefined): EnglishTranslation {
    return resolveUserLanguage(ownerPreferredLanguage) === "en" ? "eager" : "deferred"
}

/**
 * Should this viewer be told the analysis is shown in Greek? Only an English
 * viewer of a deferred run: a Greek viewer is reading the language it was
 * written in, and a run before B6 (no marker) was translated.
 */
export function englishDeferredFor(viewerLanguage: string, englishTranslation: string | null | undefined): boolean {
    return viewerLanguage === "en" && englishTranslation === "deferred"
}
