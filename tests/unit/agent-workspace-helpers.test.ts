import { describe, expect, it } from "vitest"
import { matchesQuery } from "@/lib/text/fold"
import { answerFlags, answerText, matchedOption } from "@/lib/questionnaires/answer-view"
import { cleanTemplateInput, newQuestionId, parseOptions } from "@/lib/questionnaires/template-input"

describe("list search", () => {
    it("finds Greek names typed without accents, in any order, whatever the final sigma", () => {
        expect(matchesQuery("αλεξιου γιωργος", "Γιώργος Αλεξίου")).toBe(true)
        expect(matchesQuery("ΓΙΩΡΓΟΣ", "Γιώργος Αλεξίου")).toBe(true)
        expect(matchesQuery("εθνικη 123", null, "Εθνική Ασφαλιστική", "AB-123")).toBe(true)
        expect(matchesQuery("μαρια", "Γιώργος Αλεξίου")).toBe(false)
        expect(matchesQuery("  ", undefined)).toBe(true)
    })
})

describe("questionnaire answers", () => {
    const marital = { id: "m", label: "Marital status", labelEl: "Οικογενειακή κατάσταση", options: [{ label: "Married", labelEl: "Παντρεμένος/η", value: "married" }] }

    it("reads a select answer stored as its value or as either label", () => {
        for (const stored of ["married", "Married", "Παντρεμένος/η", { value: "married" }]) {
            expect(answerText(marital, stored)).toEqual({ el: "Παντρεμένος/η", en: "Married" })
        }
        expect(matchedOption(marital, "Παντρεμένος/η")?.value).toBe("married")
    })

    it("keeps «no» and «not answered» apart", () => {
        const question = { id: "q", label: "Any claims?" }
        expect(answerText(question, false)?.en).toBe("No")
        expect(answerText(question, "")).toBeNull()
        expect(answerText(question, undefined)).toBeNull()
    })

    it("flags a topic only on a yes, whichever way the yes was stored", () => {
        const questions = [{ id: "a", label: "Previous claims?" }, { id: "b", label: "Is it in a flood zone?" }, { id: "c", label: "Σεισμός", labelEl: "Σεισμός" }]
        expect(answerFlags(questions, { a: true, b: false, c: "Ναι" })).toEqual(["claims", "earthquake"])
        expect(answerFlags(questions, { a: "true" })).toEqual(["claims"])
        expect(answerFlags(questions, {})).toEqual([])
    })
})

describe("questionnaire templates", () => {
    const question = (over: object = {}) => ({ id: "q1", type: "text", label: "Q", required: false, ...over })
    const template = (questions: unknown) => ({ name: "T", lineOfBusiness: "motor", questions })

    it("keeps every question's id, so stored answers stay with their question", () => {
        const result = cleanTemplateInput(template([question({ id: "q3" }), question({ id: "q1" })]))
        expect(result.ok && result.data.questions.map((q) => q.id)).toEqual(["q3", "q1"])
        expect(new Set(Array.from({ length: 200 }, newQuestionId)).size).toBe(200)
    })

    it("accepts one language and shows it for both", () => {
        const result = cleanTemplateInput(template([question({ label: "", labelEl: "Πόσα οχήματα έχετε;" })]))
        expect(result.ok && result.data.questions[0]).toMatchObject({ label: "Πόσα οχήματα έχετε;", labelEl: "Πόσα οχήματα έχετε;" })
    })

    it("says why it refuses", () => {
        const error = (input: unknown) => { const r = cleanTemplateInput(input); return r.ok ? null : r.error }
        expect(error({ ...template([question()]), name: " " })).toBe("NAME")
        expect(error(template([]))).toBe("QUESTIONS")
        expect(error(template([question({ label: " " })]))).toBe("QUESTION_TEXT")
        expect(error(template([question({ type: "select", options: [{ label: "A", value: "a" }] })]))).toBe("OPTIONS")
        expect(error(template([question({ type: "html" })]))).toBe("INVALID")
        expect(error(template([question(), question()]))).toBe("INVALID")
        expect(error(template([question({ label: { set: "x" } })]))).toBe("INVALID")
        expect(error(template([question({ label: "x".repeat(501) })]))).toBe("INVALID")
        expect(error(null)).toBe("INVALID")
    })

    it("reads options with spaces, keeps known values and never repeats one", () => {
        const previous = [{ label: "Third party", labelEl: "Αστική ευθύνη", value: "third_party" }]
        expect(parseOptions("Third party, Full cover", "Αστική ευθύνη, Μικτή", previous)).toEqual([
            { label: "Third party", labelEl: "Αστική ευθύνη", value: "third_party" },
            { label: "Full cover", labelEl: "Μικτή", value: "full_cover" },
        ])
        expect(parseOptions("", "Ναι,  Ναι , ").map((o) => o.value)).toEqual(["ναι", "ναι_2"])
    })
})
