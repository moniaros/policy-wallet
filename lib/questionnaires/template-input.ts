/**
 * What an advisor may save as a questionnaire template, and how the builder's
 * free text becomes one. Shared by the form and the server action, so both
 * refuse the same thing for the same reason.
 */

export const QUESTION_TYPES = ["text", "number", "boolean", "select"] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]
export interface TemplateOption { label: string; labelEl?: string; value: string }
export interface TemplateQuestion {
    id: string
    type: QuestionType
    label: string
    labelEl?: string
    required: boolean
    options?: TemplateOption[]
    /**
     * Risk-profile field this question writes (a `MappableProfileField`).
     * Optional: questions carrying a canonical `risk.*` id map without it, and
     * questions that map to nothing are simply advisor-readable notes.
     * See lib/services/questionnaire/profile-mapping.ts.
     */
    profileField?: string
}

export type TemplateInputError = "NAME" | "QUESTIONS" | "QUESTION_TEXT" | "OPTIONS" | "INVALID"
export interface TemplateInput { name: string; lineOfBusiness: string; questions: TemplateQuestion[] }

/**
 * Stored answers are keyed by question id, so an id is never derived from the
 * question's position and never reused: renumbering on save attached a client's
 * answer to whichever question had moved into its place.
 */
export function newQuestionId(): string {
    return `q_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`
}

const split = (text: string) => text.split(",").map((part) => part.trim())

/** Two comma-separated lists, matched by position. Either language may be left out. */
export function parseOptions(en: string, el: string, previous: TemplateOption[] = []): TemplateOption[] {
    const english = split(en)
    const greek = split(el)
    const taken = new Set<string>()
    const options: TemplateOption[] = []
    for (let i = 0; i < Math.max(english.length, greek.length); i++) {
        const label = english[i] || greek[i]
        const labelEl = greek[i] || english[i]
        if (!label || !labelEl) continue
        const known = previous.find((o) => o.label === label || (o.labelEl && o.labelEl === labelEl))
        const base = known?.value || label.toLowerCase().replace(/\s+/g, "_")
        let value = base
        for (let n = 2; taken.has(value); n++) value = `${base}_${n}`
        taken.add(value)
        options.push({ label, labelEl, value })
    }
    return options
}

const text = (value: unknown, max: number): string | null => {
    if (value === undefined || value === null) return ""
    if (typeof value !== "string") return null
    const trimmed = value.trim()
    return trimmed.length <= max ? trimmed : null
}

/** The template as it may be stored, or the reason it may not. */
export function cleanTemplateInput(input: unknown): { ok: true; data: TemplateInput } | { ok: false; error: TemplateInputError } {
    const fail = (error: TemplateInputError) => ({ ok: false as const, error })
    if (!input || typeof input !== "object") return fail("INVALID")
    const raw = input as Record<string, unknown>
    const name = text(raw.name, 120)
    const lineOfBusiness = text(raw.lineOfBusiness, 60)
    if (name === null || !lineOfBusiness) return fail("INVALID")
    if (!name) return fail("NAME")
    if (!Array.isArray(raw.questions) || raw.questions.length === 0) return fail("QUESTIONS")
    if (raw.questions.length > 60) return fail("INVALID")

    const ids = new Set<string>()
    const questions: TemplateQuestion[] = []
    for (const entry of raw.questions) {
        if (!entry || typeof entry !== "object") return fail("INVALID")
        const q = entry as Record<string, unknown>
        const id = text(q.id, 80)
        const en = text(q.label, 500)
        const el = text(q.labelEl, 500)
        const profileField = text(q.profileField, 80)
        if (!id || ids.has(id) || en === null || el === null || profileField === null) return fail("INVALID")
        if (!QUESTION_TYPES.includes(q.type as QuestionType)) return fail("INVALID")
        if (!en && !el) return fail("QUESTION_TEXT")
        ids.add(id)

        const question: TemplateQuestion = { id, type: q.type as QuestionType, label: en || el, labelEl: el || en, required: q.required === true }
        if (profileField) question.profileField = profileField
        if (question.type === "select") {
            if (!Array.isArray(q.options) || q.options.length > 40) return fail("OPTIONS")
            const options: TemplateOption[] = []
            for (const option of q.options) {
                const label = text(option?.label, 200)
                const labelEl = text(option?.labelEl, 200)
                const value = text(option?.value, 200)
                if (!label || labelEl === null || !value) return fail("OPTIONS")
                options.push({ label, labelEl: labelEl || label, value })
            }
            if (options.length < 2) return fail("OPTIONS")
            question.options = options
        }
        questions.push(question)
    }
    return { ok: true, data: { name, lineOfBusiness, questions } }
}
