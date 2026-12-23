/**
 * A questionnaire answer as the advisor reads it, and the few answers worth a
 * second look. Pure: it restates what the client declared and concludes nothing.
 */

export interface AnsweredQuestion {
    id: string
    label: string
    labelEl?: string
    options?: { label: string; labelEl?: string; value: string }[]
}

type Text = { el: string; en: string }

const YES = /^(true|yes|ναι)$/i
const NO = /^(false|no|όχι|οχι)$/i

/** The stored value: a bare answer, or `{ value }` from the API writer. */
function rawAnswer(entry: unknown): unknown {
    return entry && typeof entry === "object" && "value" in entry ? (entry as { value: unknown }).value : entry
}

/** The option a select answer names, whether it was stored as its value or as the label shown. */
export function matchedOption(question: Pick<AnsweredQuestion, "options">, entry: unknown) {
    const raw = rawAnswer(entry)
    if (typeof raw !== "string" || !Array.isArray(question.options)) return undefined
    const answer = raw.trim()
    return question.options.find((o) => o && (o.value === answer || o.label === answer || o.labelEl === answer))
}

/** Null when the client left the question unanswered. */
export function answerText(question: AnsweredQuestion, entry: unknown): Text | null {
    const raw = rawAnswer(entry)
    if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) return null
    const option = matchedOption(question, raw)
    if (option) return { el: option.labelEl || option.label, en: option.label }
    const text = String(raw).trim()
    if (YES.test(text)) return { el: "Ναι", en: "Yes" }
    if (NO.test(text)) return { el: "Όχι", en: "No" }
    return { el: text, en: text }
}

export type AnswerFlag = "claims" | "preexisting" | "earthquake" | "flood"

const FLAGS: [AnswerFlag, RegExp][] = [
    ["claims", /claim|ζημι/i],
    ["preexisting", /pre-?existing|προϋπάρχ/i],
    ["earthquake", /earthquake|σεισμ/i],
    ["flood", /flood|πλημμ[υύ]ρ/i],
]

/** Topics the client answered «Yes» to that an advisor will want to ask more about. */
export function answerFlags(questions: AnsweredQuestion[], answers: Record<string, unknown>): AnswerFlag[] {
    const found = new Set<AnswerFlag>()
    for (const question of questions) {
        if (answerText(question, answers[question.id])?.en !== "Yes") continue
        for (const [flag, pattern] of FLAGS) {
            if (pattern.test(`${question.label} ${question.labelEl ?? ""}`)) found.add(flag)
        }
    }
    return [...found]
}
