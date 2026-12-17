import { resolveLocale } from "@/lib/i18n/format"
/**
 * Display formatting for AI-extracted amount strings (coverage limits,
 * deductibles, perk usage limits). Extraction preserves the document's raw
 * text, so values arrive as "1500000", "10%", "Varies", "2 επισκέψεις", …
 * Only explicit monetary context supplies a currency. Known English
 * placeholders localize; anything else passes through untouched.
 */
export function formatExtractedAmount(
    raw: string | number | null | undefined,
    lang: 'el' | 'en',
    currency?: string | null
): string {
    const text = String(raw ?? '').trim()
    if (!text) return ''
    // A yes/no extraction confirms no amount or limit.
    if (/^(ναι|όχι|οχι|yes|no|true|false)$/i.test(text)) return lang === 'el' ? 'Δεν έχει καταγραφεί ποσό' : 'No amount recorded'

    if (/^(varies|variable)$/i.test(text)) {
        return lang === 'el' ? 'Μεταβλητό' : 'Varies'
    }
    if (/^(unlimited|no limit)$/i.test(text)) {
        return lang === 'el' ? 'Απεριόριστο' : 'Unlimited'
    }

    // A symbol in the original text takes precedence. Preserve ambiguous
    // punctuation and units exactly, including percentages and visit counts.
    const match = text.match(/^(\u20ac|\u00a3|\$)?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(\u20ac|\u00a3|\$)?$/)
    if (!match || (match[1] && match[3])) return text
    const symbol = match[1] || match[3]
    if (symbol === '$') return text
    const n = Number(match[2].replace(/,/g, ''))
    if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) return text
    return formatCoverageAmount(n, lang, symbol === '\u20ac' ? 'EUR' : symbol === '\u00a3' ? 'GBP' : currency)
}

/** A row's currency overrides the document currency, never the wallet's edited premium. */
export function formatCoverageAmount(value: number, lang: 'el' | 'en', currency?: string | null) {
    if (!Number.isFinite(value)) return '\u2014'
    const code = typeof currency === 'string' ? currency.trim().toUpperCase() : ''
    return new Intl.NumberFormat(resolveLocale(lang), {
        ...(/^[A-Z]{3}$/.test(code) ? { style: 'currency', currency: code } : {}),
        minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
        maximumFractionDigits: 6,
    }).format(value)
}

/** health.checkup.limitAmount is explicitly denominated in euros by AcordDataSchema. */
export function formatCheckupCap(value: string | number, language: 'el' | 'en') {
    return formatExtractedAmount(value, language, 'EUR')
}
