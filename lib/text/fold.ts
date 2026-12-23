/**
 * Accent-insensitive, case-insensitive matching. «Εθνικη» must find «Εθνική
 * Ασφαλιστική»: Greek is typed without accents on most phone keyboards, and
 * a final «ς» is the same letter as «σ».
 */
export function foldText(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/ς/g, "σ")
}

/** Does every word of the query appear somewhere in these fields? «αλεξιου γιωργος» finds «Γιώργος Αλεξίου». */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
    const words = foldText(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return true
    const text = foldText(fields.filter(Boolean).join(" "))
    return words.every((word) => text.includes(word))
}
