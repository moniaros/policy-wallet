export function checkupFlagContradicted(data: unknown): boolean {
    const evidence = data as { extraction?: { sources?: Record<string, { snippet?: string }> } } | null
    return excludesAnnualCheckup(evidence?.extraction?.sources?.["acordData.health.annualCheckupIncluded"]?.snippet)
}

// A located quote can contradict the extracted boolean. This is a veto,
// never a way to infer an entitlement, price, or allowance from keywords.
export function excludesAnnualCheckup(snippet: unknown): boolean {
    if (typeof snippet !== "string") return false
    const clause = snippet.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/ς/g, "σ").replace(/[-‐‑–\s]+/g, " ")
    return /\b(?:annual |yearly )?(?:health |medical )?check ?up (?:is |are )?(?:not (?:included|covered|provided)|excluded)\b/.test(clause) ||
        /\b(?:does not (?:include|cover)|excludes) (?:an? )?(?:annual |yearly )?(?:health |medical )?check ?up\b/.test(clause) ||
        /(?:δεν (?:περιλαμβανεται|καλυπτεται|παρεχεται)|εξαιρειται) (?:ο )?(?:ετησιοσ )?(?:προληπτικοσ ελεγχοσ|check ?up|τσεκ απ)/.test(clause) ||
        /(?:προληπτικοσ ελεγχοσ|check ?up|τσεκ απ) (?:δεν (?:περιλαμβανεται|καλυπτεται|παρεχεται)|εξαιρειται)/.test(clause)
}
