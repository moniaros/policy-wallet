/** Whole euros from what someone typed: «180.000», «180,000», «1.250,50 €». Null when it holds no number. */
export function parseEuros(text: string): number | null {
    const digits = text.replace(/[.,]\d{1,2}(?=\s*€?\s*$)/, "").replace(/\D/g, "")
    return digits ? Math.min(100_000_000, Number(digits)) : null
}
